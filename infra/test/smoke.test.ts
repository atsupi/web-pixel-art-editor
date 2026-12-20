import * as cdk from "aws-cdk-lib";
import { describe, expect, it } from "vitest";

describe("CDK App bootstrap", () => {
  it("synthsizes an empty CDK app without errors", () => {
    const app = new cdk.App();
    const assembly = app.synth();
    expect(assembly.stacks).toHaveLength(0);
  });
});
