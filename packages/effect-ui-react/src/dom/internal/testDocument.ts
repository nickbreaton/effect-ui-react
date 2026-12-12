/** The global document, or an error that says how `helper`'s test can get one. */
export const testDocument = (helper: string): Document => {
  if (typeof document !== "undefined") return document
  throw new Error(
    `${helper} needs a DOM, set up before the test's imports. With Vitest, start the file with \`// @vitest-environment happy-dom\`.`
  )
}
