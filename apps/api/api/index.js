// Vercel serverless entrypoint — imports tsc/nest-compiled dist so NestJS
// decorator metadata (emitDecoratorMetadata) is preserved.
const handlerModule = require('../dist/serverless');
module.exports = handlerModule.default || handlerModule;
