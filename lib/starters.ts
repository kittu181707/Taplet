// Prompt starters only. Each choice uses the ordinary task input and planner.
export const starters = [
  {
    name: "Explore books",
    icon: "books",
    preview: "Sort design books by year",
    goal: "Find books about the history of design and sort them by publication year.",
  },
  {
    name: "Find discussions",
    icon: "discussion",
    preview: "Find Reddit posts about standing desks",
    goal: "Make a shortlist of Reddit discussions about standing desks.",
  },
  {
    name: "Check the weather",
    icon: "weather",
    preview: "Check Lisbon’s five-day forecast",
    goal: "Compare the next 5 days of weather in Lisbon for outdoor photography.",
  },
  {
    name: "Build a watchlist",
    icon: "watchlist",
    preview: "Build a 20-minute Excel watchlist",
    goal: "Find Excel pivot table tutorials on YouTube that fit into 20 minutes.",
  },
  {
    name: "Compare videos",
    icon: "compare",
    preview: "Compare views and likes on baking videos",
    goal: "Compare views and likes on YouTube videos about baking sourdough.",
  },
  {
    name: "Find tutorials",
    icon: "tutorial",
    preview: "Find portrait lighting tutorials",
    goal: "Find beginner video tutorials on framing and lighting a portrait.",
  },
  {
    name: "Explore podcasts",
    icon: "podcasts",
    preview: "Find podcasts about design",
    goal: "Find podcast episodes about designing everyday objects.",
  },
] as const;
