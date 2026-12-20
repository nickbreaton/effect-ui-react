const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }

let users = 0
let previous: boolean | undefined
let wasDefined = false

export const acquireActEnvironment = (): () => void => {
  if (users === 0) {
    previous = environment.IS_REACT_ACT_ENVIRONMENT
    wasDefined = Object.hasOwn(environment, "IS_REACT_ACT_ENVIRONMENT")
  }
  environment.IS_REACT_ACT_ENVIRONMENT = true
  users++
  return () => {
    if (--users > 0) return
    if (wasDefined) environment.IS_REACT_ACT_ENVIRONMENT = previous
    else delete environment.IS_REACT_ACT_ENVIRONMENT
  }
}
