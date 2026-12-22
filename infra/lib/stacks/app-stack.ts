import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecr_assets from "aws-cdk-lib/aws-ecr-assets";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as ecs_patterns from "aws-cdk-lib/aws-ecs-patterns";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as ssm from "aws-cdk-lib/aws-ssm";
import type { Construct } from "constructs";

export interface AppStackProps extends cdk.StackProps {
  dataBucket: s3.IBucket;
  openAiApiKeyParamName: string;
}

export class AppStack extends cdk.Stack {
  public readonly serviceUrl: string;

  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);

    // NAT-free VPC（Public Subnet のみ 2AZ）
    const vpc = new ec2.Vpc(this, "PixelArtVpc", {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: "Public",
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
      ],
    });

    const cluster = new ecs.Cluster(this, "PixelArtCluster", {
      vpc,
      containerInsightsV2: ecs.ContainerInsights.DISABLED,
    });

    // SSM Parameter Store（SecureString）から OPENAI_API_KEY を参照
    const openAiApiKeyParam =
      ssm.StringParameter.fromSecureStringParameterAttributes(
        this,
        "OpenAiApiKeyParam",
        {
          parameterName: props.openAiApiKeyParamName,
        },
      );

    // リポジトリルートをビルドコンテキストに docker/Dockerfile を ARM64 でビルド
    const repoRoot = path.resolve(__dirname, "../../..");
    const image = ecs.ContainerImage.fromAsset(repoRoot, {
      file: "docker/Dockerfile",
      platform: ecr_assets.Platform.LINUX_ARM64,
    });

    const fargateService =
      new ecs_patterns.ApplicationLoadBalancedFargateService(
        this,
        "PixelArtService",
        {
          cluster,
          cpu: 256,
          memoryLimitMiB: 512,
          desiredCount: 1,
          publicLoadBalancer: true,
          assignPublicIp: true, // NAT-free のため Public IP を付与して ECR/OpenAI/S3 へ疎通
          taskSubnets: { subnetType: ec2.SubnetType.PUBLIC },
          circuitBreaker: { rollback: true },
          minHealthyPercent: 100,
          runtimePlatform: {
            cpuArchitecture: ecs.CpuArchitecture.ARM64,
            operatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
          },
          taskImageOptions: {
            image,
            containerPort: 8000,
            environment: {
              DATA_BUCKET_NAME: props.dataBucket.bucketName,
              DATA_S3_PREFIX: "pixel-art",
            },
            secrets: {
              OPENAI_API_KEY: ecs.Secret.fromSsmParameter(openAiApiKeyParam),
            },
            logDriver: ecs.LogDrivers.awsLogs({
              streamPrefix: "pixel-art",
              logRetention: logs.RetentionDays.ONE_WEEK,
            }),
          },
          healthCheckGracePeriod: cdk.Duration.seconds(60),
          idleTimeout: cdk.Duration.seconds(180),
        },
      );

    // ALB ヘルスチェックを FastAPI の /health に向ける
    fargateService.targetGroup.configureHealthCheck({
      path: "/health",
      healthyHttpCodes: "200",
      interval: cdk.Duration.seconds(30),
      timeout: cdk.Duration.seconds(5),
    });

    // Fargate タスクロールへ S3 バケットの読み書き権限を付与
    props.dataBucket.grantReadWrite(fargateService.taskDefinition.taskRole);

    this.serviceUrl = `http://${fargateService.loadBalancer.loadBalancerDnsName}`;

    new cdk.CfnOutput(this, "AppUrl", {
      value: this.serviceUrl,
      description: "Public ALB URL for Web Pixel Art Editor",
    });
  }
}
