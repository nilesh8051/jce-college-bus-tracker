/**
 * Lightweight Babel AST plugin that strips console.log and console.debug calls
 * from production bundles while preserving console.warn and console.error.
 */
module.exports = function stripProductionConsolePlugin() {
  return {
    name: 'jce-strip-production-console',
    visitor: {
      CallExpression(path) {
        if (process.env.NODE_ENV !== 'production') return;
        const callee = path.get('callee');
        if (!callee.isMemberExpression()) return;
        const obj = callee.get('object');
        const prop = callee.get('property');
        if (
          obj.isIdentifier({ name: 'console' }) &&
          prop.isIdentifier() &&
          (prop.node.name === 'log' || prop.node.name === 'debug')
        ) {
          if (path.parentPath && path.parentPath.isExpressionStatement()) {
            path.parentPath.remove();
          } else {
            path.replaceWithSourceString('void 0');
          }
        }
      },
    },
  };
};
