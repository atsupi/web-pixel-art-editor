import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import * as ecs from "aws-cdk-lib/aws-ecs";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { AppStack } from "../lib/stacks/app-stack";
import { DataStack } from "../lib/stacks/data-stack";

describe("PixelArt Stacks", () => {
  beforeEach(() => {
    // テスト時にローカルの Docker アセット解決をスキップ
    vi.spyOn(ecs.ContainerImage, "fromAsset").mockReturnValue(
      ecs.ContainerImage.fromRegistry(
        "public.ecr.aws/docker/library/python:3.12-slim",
      ) as unknown as ecs.AssetImage,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("DataStack: S3バケットがパブリックアクセス遮断・RETAIN設定で作成される", () => {
    const app = new cdk.App();
    const dataStack = new DataStack(app, "TestDataStack");
    const template = Template.fromStack(dataStack);

    template.resourceCountIs("AWS::S3::Bucket", 1);
    template.hasResource("AWS::S3::Bucket", {
      DeletionPolicy: "Retain",
      UpdateReplacePolicy: "Retain",
      Properties: {
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
        VersioningConfiguration: {
          Status: "Enabled",
        },
      },
    });
  });

  describe("AppStack", () => {
    function createAppTemplate(): Template {
      const app = new cdk.App();
      const dataStack = new DataStack(app, "TestDataStack");
      const appStack = new AppStack(app, "TestAppStack", {
        dataBucket: dataStack.dataBucket,
        openAiApiKeyParamName: "/web-pixel-art-editor/OPENAI_API_KEY",
      });
      return Template.fromStack(appStack);
    }

    it("NAT-free構成: NAT Gatewayが0個で、パブリックサブネットが2AZ分作成される", () => {
      const template = createAppTemplate();

      template.resourceCountIs("AWS::EC2::NatGateway", 0);
      template.resourceCountIs("AWS::EC2::Subnet", 2);
      template.allResourcesProperties("AWS::EC2::Subnet", {
        MapPublicIpOnLaunch: true,
      });
    });

    it("Fargateタスク定義: ARM64指定とDATA_BUCKET_NAME環境変数が設定されている", () => {
      const template = createAppTemplate();

      template.hasResourceProperties("AWS::ECS::TaskDefinition", {
        Cpu: "256",
        Memory: "512",
        RuntimePlatform: {
          CpuArchitecture: "ARM64",
          OperatingSystemFamily: "LINUX",
        },
        ContainerDefinitions: Match.arrayWith([
          Match.objectLike({
            Environment: Match.arrayWith([
              Match.objectLike({
                Name: "DATA_BUCKET_NAME",
                Value: Match.anyValue(), // DataStack からのクロススタック参照 (Fn::ImportValue)
              }),
              {
                Name: "DATA_S3_PREFIX",
                Value: "pixel-art",
              },
            ]),
            Secrets: Match.arrayWith([
              Match.objectLike({
                Name: "OPENAI_API_KEY",
              }),
            ]),
          }),
        ]),
      });
    });

    it("IAM権限: タスクロールにS3バケットの読み書き権限が付与されている", () => {
      const template = createAppTemplate();

      template.hasResourceProperties("AWS::IAM::Policy", {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({
              Effect: "Allow",
              Action: Match.arrayWith([
                "s3:GetObject*",
                "s3:GetBucket*",
                "s3:List*",
                "s3:PutObject",
              ]),
            }),
          ]),
        },
      });
    });
  });
});
