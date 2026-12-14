/**
 * 取色器的持久化设置。
 *
 * 只有一个开关：Agent 能不能调用 pick_color。默认允许调用；
 * 关掉之后宿主会撤下工具和提示词，面板里也会如实显示关闭状态。
 */

import { readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/**
 * 状态文件路径，跟着宿主的 DSH_HOME 走。
 * @returns {string}
 */
function stateFile() {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, 'plugin-data', 'dsh-color-picker', 'state.json')
}

/**
 * 启动时读一次状态；文件不存在或读坏了都按默认允许处理。
 * @returns {{ agentEnabled: boolean }}
 */
export function loadState() {
  try {
    const raw = JSON.parse(readFileSync(stateFile(), 'utf8'))
    if (raw !== null && typeof raw === 'object' && typeof raw.agentEnabled === 'boolean') {
      return { agentEnabled: raw.agentEnabled }
    }
  } catch {}
  return { agentEnabled: true }
}

/**
 * 原子地写回状态，先写临时文件再改名。
 * @param {{ agentEnabled: boolean }} state
 */
export async function saveState(state) {
  const file = stateFile()
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify({ agentEnabled: state.agentEnabled === true }), { encoding: 'utf8', mode: 0o600 })
  await rename(temp, file)
}
