#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { AppStack } from "../lib/stacks/app-stack";
import { DataStack } from "../lib/stacks/data-stack";

const app = new cdk.App();

const env: cdk.Environment = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? "ap-northeast-1",
};

const dataStack = new DataStack(app, "PixelArtDataStack", { env });

const appStack = new AppStack(app, "PixelArtAppStack", {
  env,
  dataBucket: dataStack.dataBucket,
  openAiApiKeyParamName: "/web-pixel-art-editor/OPENAI_API_KEY",
});

appStack.addStackDependency(dataStack);
