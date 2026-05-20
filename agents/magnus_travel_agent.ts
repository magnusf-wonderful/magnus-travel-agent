import { w } from "@wonderful/types/schema";
import { locationSearch } from "../src/skills/location-search";

export const magnusTravelAgent = w.agent({
	name: "magnus_travel_agent",
	prompt: "agents/magnus_travel_agent_prompt.md",
	skills: [locationSearch],
});

export default magnusTravelAgent;
