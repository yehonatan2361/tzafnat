import { createSiteServer } from "./static-server.mjs";
import { serverHost, serverPort, siteRoot } from "../support/constants.js";

const siteServer = createSiteServer(siteRoot);

siteServer.listen(serverPort, serverHost, () => {
   console.log(`site server listening on http://${serverHost}:${serverPort} serving ${siteRoot}`);
});

const stopServer = () => siteServer.close(() => process.exit(0));
process.on("SIGTERM", stopServer);
process.on("SIGINT", stopServer);
