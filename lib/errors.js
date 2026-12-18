/**
 * 取色器的可识别错误。
 *
 * 工具失败时宿主主要把 Error.message 交给模型，因此消息本身也是稳定的
 * JSON 文本；调用方或测试仍可直接读取 code / detail / details。
 */
export class ColorPickerError extends Error {
  /**
   * @param {string} code 稳定的机器可读错误码。
   * @param {string} message 给人和模型看的原因。
   * @param {Record<string, unknown>} [details] 可随错误返回的定位信息。
   */
  constructor(code, message, details = {}) {
    super(JSON.stringify({ error: code, message, ...details }))
    this.name = 'ColorPickerError'
    this.code = code
    this.detail = message
    this.details = details
  }

  toJSON() {
    return { error: this.code, message: this.detail, ...this.details }
  }
}
