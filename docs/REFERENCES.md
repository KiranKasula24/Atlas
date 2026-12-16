# Developer documentation

Use official docs for actual installed versions; check compatibility rather than blindly using latest examples. These references are implementation guidance, not evidence Atlas has been built or audited.

- Codex repository instructions: https://learn.chatgpt.com/docs/agent-configuration/agents-md
- Code0 official guides: https://www.frigga.cloud/docs/code0 ; https://www.frigga.cloud/docs/code0/code-graph ; https://www.frigga.cloud/docs/code0/feature-mapping ; https://www.frigga.cloud/docs/code0/install-and-connect
- Node releases: https://nodejs.org/en/about/previous-releases ; worker threads: https://nodejs.org/api/worker_threads.html
- TypeScript compiler API: https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API ; TS module resolution: https://www.typescriptlang.org/docs/handbook/modules/reference.html
- Express security/reliability/error handling: https://expressjs.com/en/advanced/best-practice-security/ ; https://expressjs.com/en/advanced/best-practice-performance/ ; https://expressjs.com/en/guide/error-handling.html
- MongoDB index docs: https://www.mongodb.com/docs/manual/core/index-unique/ ; https://www.mongodb.com/docs/manual/core/indexes/index-types/index-compound/ ; Mongoose: https://mongoosejs.com/docs/guide.html
- Sessions: https://expressjs.com/en/resources/middleware/session.html ; https://github.com/jdesboeufs/connect-mongo
- GitHub source archives: https://docs.github.com/en/repositories/working-with-files/using-files/downloading-source-code-archives ; REST repositories: https://docs.github.com/en/rest/repos/repos
- ZIP reader: https://github.com/thejoshwolfe/yauzl ; uploads: https://expressjs.com/en/resources/middleware/multer.html
- OWASP file upload and SSRF: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html ; https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
- Zod: https://zod.dev/ ; Vitest: https://vitest.dev/ ; Supertest: https://github.com/forwardemail/supertest
- UI: https://vite.dev/guide/ ; https://ui.shadcn.com/docs ; https://tanstack.com/query/latest/docs/framework/react/overview ; https://reactflow.dev/learn/layouting/layouting ; https://reactflow.dev/examples/layout/dagre ; https://github.com/microsoft/monaco-editor ; https://playwright.dev/docs/intro

When a version-dependent implementation decision is made, add relevant doc URL, package version and decision to PROGRESS or TECHNICAL. Do not paste copyrighted documentation wholesale.
