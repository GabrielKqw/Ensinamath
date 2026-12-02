import { execFile } from "node:child_process";
import { localDocker } from "../check-local-db-network.mjs";
import { requireValue } from "./contracts.mts";

const image = "ensinamath-pdf-worker:4.7";
const timeout = 20_000;
const maxOutput = 8 * 1024 * 1024;

export async function runWorker(input: Buffer, selfTest: boolean, deadline = timeout) {
  const { docker, env, context } = (() => {
    try {
      return localDocker();
    } catch {
      throw new Error("extractor_unavailable");
    }
  })();
  let id: string;
  try {
    const imageId = docker(["image", "inspect", "--format", "{{.Id}}", image]);
    requireValue(/^sha256:[a-f0-9]{64}$/.test(imageId));
    id = docker(["container", "create", "--pull", "never", "-i",
      "--network", "none", "--ipc", "none", "--read-only", "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges", "--user", "65534:65534",
      "--label", "org.ensinamath.ingestion.worker=true",
      "--pids-limit", "1", "--memory", "512m", "--memory-swap", "512m", "--cpus", "1",
      "--log-driver", "none", imageId, ...(selfTest ? ["--self-test"] : [])]);
    requireValue(/^[a-f0-9]{64}$/.test(id));
  } catch {
    throw new Error("extractor_unavailable");
  }
  try {
    const [container] = JSON.parse(docker(["container", "inspect", id]));
    const host = container.HostConfig;
    requireValue(container.Id === id && container.Mounts.length === 0 && container.Config.User === "65534:65534" &&
      host.NetworkMode === "none" && host.IpcMode === "none" && host.ReadonlyRootfs && !host.Privileged &&
      !host.PublishAllPorts && !Object.keys(host.PortBindings ?? {}).length && host.LogConfig.Type === "none" &&
      host.CapDrop?.includes("ALL") && !host.CapAdd?.length && host.SecurityOpt?.includes("no-new-privileges") &&
      host.PidsLimit === 1 && host.Memory === 512 * 1024 * 1024 && host.MemorySwap === host.Memory &&
      host.NanoCpus === 1_000_000_000);
    return await new Promise<Buffer>((resolve, reject) => {
      const child = execFile("docker", ["--context", context, "container", "start", "-ai", id], {
        timeout: Math.min(deadline, timeout), maxBuffer: maxOutput, windowsHide: true, encoding: "buffer",
        env: { ...env, NODE_ENV: "production" },
      }, (error, stdout) => error ? reject(new Error(error.killed || error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
        ? "pdf_limit" : "pdf_worker_failed")) : resolve(stdout));
      child.stdin?.on("error", () => {});
      child.stdin?.end(input);
    });
  } finally {
    try {
      docker(["container", "rm", "-f", id]);
    } catch {
      throw new Error("extractor_cleanup_failed");
    }
  }
}
