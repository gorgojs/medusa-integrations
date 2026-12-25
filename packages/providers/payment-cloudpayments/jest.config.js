const { loadEnv } = require("@medusajs/utils")
loadEnv("test", process.cwd())

const baseConfig = {
  transform: {
    "^.+\\.[jt]s$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "typescript", decorators: true },
          // Pin target to match tsconfig — recent @swc/jest defaults to es2023
          // which the pinned @swc/core (1.5.7) doesn't support.
          target: "es2021",
        },
      },
    ],
    "^.+\\.mjs$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "ecmascript" },
          target: "es2021",
        },
        module: { type: "commonjs" },
      },
    ],
  },
  testEnvironment: "node",
  moduleFileExtensions: ["js", "mjs", "ts", "json"],
  modulePathIgnorePatterns: ["dist/", "<rootDir>/.medusa/"],
}

module.exports = {
  ...baseConfig,
  testMatch: ["**/src/**/__tests__/**/*.unit.spec.[jt]s"],
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/**/__tests__/**",
    "!src/admin/**",
  ],
  coverageThreshold: { global: { lines: 80 } },
}
