import { w } from "@wonderful/types/schema";
import magnusTravelAgent from "../agents/magnus_travel_agent";
import weatherForecast from "../agents/skills/weather_forecast";
import routePlanning from "../agents/skills/route-planning";
import travelAgentRestaurantFinder from "../agents/skills/travel_agent_restaurant_finder";

const sandbox = w.env({
  name: "sandbox",
  url: "https://danish.api.sb.wonderful.ai",
  tenant: "danish",
});

export default w.account({
  name: "magnus-agent",
  skills: [weatherForecast, routePlanning, travelAgentRestaurantFinder],
  agents: [magnusTravelAgent],
  envs: [sandbox],
});
