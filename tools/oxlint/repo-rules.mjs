const noSchemaAny = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow Schema.Any; use real schemas or Schema.declare with a precise type.",
    },
    schema: [],
  },
  create(context) {
    const schemaNamespaces = new Set(["Schema"])

    return {
      ImportDeclaration(node) {
        if (node.source?.value !== "effect/Schema" && node.source?.value !== "effect") {
          return
        }
        for (const specifier of node.specifiers ?? []) {
          if (
            node.source.value === "effect/Schema" &&
            specifier.type === "ImportNamespaceSpecifier"
          ) {
            schemaNamespaces.add(specifier.local.name)
          }
          if (
            node.source.value === "effect/Schema" &&
            specifier.type === "ImportSpecifier" &&
            specifier.imported?.name === "Any"
          ) {
            context.report({
              node: specifier,
              message:
                "Never use Schema.Any. Describe data with real schemas, or use Schema.declare with a precise type for live objects.",
            })
          }
          if (
            node.source.value === "effect" &&
            specifier.type === "ImportSpecifier" &&
            specifier.imported?.name === "Schema"
          ) {
            schemaNamespaces.add(specifier.local.name)
          }
        }
      },
      MemberExpression(node) {
        if (
          !node.computed &&
          node.object?.type === "Identifier" &&
          schemaNamespaces.has(node.object.name) &&
          node.property?.type === "Identifier" &&
          node.property.name === "Any"
        ) {
          context.report({
            node,
            message:
              "Never use Schema.Any. Describe data with real schemas, or use Schema.declare with a precise type for live objects.",
          })
        }
      },
    }
  },
}

const noPromiseResolveThen = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow Promise.resolve().then(...) microtask scheduling hacks.",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee
        if (
          callee?.type !== "MemberExpression" ||
          callee.computed ||
          callee.property?.type !== "Identifier" ||
          callee.property.name !== "then"
        ) {
          return
        }
        const obj = callee.object
        if (
          obj?.type === "CallExpression" &&
          obj.callee?.type === "MemberExpression" &&
          !obj.callee.computed &&
          obj.callee.object?.type === "Identifier" &&
          obj.callee.object.name === "Promise" &&
          obj.callee.property?.type === "Identifier" &&
          obj.callee.property.name === "resolve"
        ) {
          context.report({
            node,
            message:
              "Avoid Promise.resolve().then(...) scheduling hacks. React bridge updates must flow synchronously from commit() to useSyncExternalStore.",
          })
        }
      },
    }
  },
}

export default {
  meta: { name: "repo" },
  rules: {
    "no-schema-any": noSchemaAny,
    "no-promise-resolve-then": noPromiseResolveThen,
  },
}
