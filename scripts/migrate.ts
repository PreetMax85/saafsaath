import { connect } from "./connect";
connect().then(async ({ close }) => { await close(); console.log("Database is up to date."); });
