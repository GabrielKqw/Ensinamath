import { testBrowser } from "./browser.mjs";
import { createStack } from "./stack.mjs";

const stack = await createStack();
try {
  await testBrowser(stack);
} finally {
  await stack.close();
}
