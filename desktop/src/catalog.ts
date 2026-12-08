/* SPDX-License-Identifier: Apache-2.0 */
import { elAI } from "../../apps/el-ai/manifest.ts";
import { elEngine } from "../../apps/el-engine/manifest.ts";
export const applications = [elAI, elEngine] as const;
