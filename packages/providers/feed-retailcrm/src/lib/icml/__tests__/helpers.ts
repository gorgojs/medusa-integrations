import { Writable } from "stream"

import type { Logger } from "@medusajs/framework/types"
import { XMLParser, XMLValidator } from "fast-xml-parser"

export const mockLogger = () =>
  ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    log: jest.fn(),
    activity: jest.fn(),
    progress: jest.fn(),
    failure: jest.fn(),
    success: jest.fn(),
    panic: jest.fn(),
    shouldLog: jest.fn(),
    setLogLevel: jest.fn(),
    unsetLogLevel: jest.fn(),
  }) as unknown as Logger & {
    debug: jest.Mock
    warn: jest.Mock
  }

/** A stream that keeps what it receives. */
export const memoryStream = (options: { highWaterMark?: number; delayMs?: number } = {}) => {
  const chunks: string[] = []
  let writes = 0
  const stream = new Writable({
    highWaterMark: options.highWaterMark,
    write(chunk, _encoding, callback) {
      writes++
      chunks.push(chunk.toString())
      if (options.delayMs) {
        setTimeout(callback, options.delayMs)
      } else {
        callback()
      }
    },
  })
  return {
    stream,
    text: () => chunks.join(""),
    writes: () => writes,
  }
}

const ARRAYS = new Set(["category", "offer", "categoryId", "picture", "param"])

/** Parses ICML the way a reader would, attributes under `@`. */
export const parseIcml = (xml: string) => {
  const valid = XMLValidator.validate(xml)
  if (valid !== true) {
    throw new Error(`Invalid XML: ${JSON.stringify(valid)}`)
  }
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    isArray: (name) => ARRAYS.has(name),
  }).parse(xml)
}
