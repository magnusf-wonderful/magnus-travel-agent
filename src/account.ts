import { w } from "@wonderful/types/schema";
import { magnusTravelAgent } from "../agents/magnus_travel_agent";
import { locationSearch } from "./skills/location-search";

const sandbox = w.env({
  name: "sandbox",
  url: "https://danish.api.sb.wonderful.ai",
  tenant: "danish",
});

export default w.account({
  name: "magnus-agent",
  skills: [locationSearch],
  agents: [magnusTravelAgent],
  envs: [sandbox],
});
