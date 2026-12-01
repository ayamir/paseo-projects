import { pollCheckoutGone } from "./managed-ovnfs.mjs";

// PP may stop waiting while a read-only probe is still inside a filesystem call.
process.on("disconnect", () => process.exit());
const [root, record] = process.argv.slice(2);
let reply;
try {
  reply = { gone: await pollCheckoutGone(JSON.parse(record), root) };
} catch (e) {
  reply = { error: e.message };
}
if (process.connected) process.send(reply);
