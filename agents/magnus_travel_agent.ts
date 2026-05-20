import { w } from "@wonderful/types/schema";
import { weatherForecast } from "../src/skills/weather-forecast";

export const magnusTravelAgent = w.agent({
	name: "magnus_travel_agent",
	description: "Answers travel weather questions by validating a city and checking rain likelihood for a date",
	prompt: "agents/magnus_travel_agent_prompt.md",
	skills: [weatherForecast],
});

export default magnusTravelAgent;
