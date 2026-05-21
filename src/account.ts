import { w } from "@wonderful/types/schema";
import magnusTravelAgent from "../agents/magnus_travel_agent";
import weatherForecast from "../agents/skills/weather-forecast";

const sandbox = w.env({
  name: "sandbox",
  url: "https://danish.api.sb.wonderful.ai",
  tenant: "danish",
});

export default w.account({
  name: "magnus-agent",
  skills: [weatherForecast],
  agents: [magnusTravelAgent],
  envs: [sandbox],
});
