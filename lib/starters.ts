// Prompt starters only. Each choice uses the ordinary task input and planner.
export const starters = [
  {
    name: "Explore books",
    icon: "books",
    preview: "Sort design books by year",
    goal: "Find books about the history of design and sort them by publication year.",
  },
  {
    name: "Translate text",
    icon: "discussion",
    preview: "Translate a note into Hindi",
    goal: "Compare tools that translate English text into Hindi.",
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
    name: "Create narration",
    icon: "tutorial",
    preview: "Turn a paragraph into narration",
    goal: "Find a tool that makes a spoken narration from a short paragraph.",
  },
  {
    name: "Clean a recording",
    icon: "podcasts",
    preview: "Remove noise from a recording",
    goal: "Remove background noise from my voice recording.",
  },
] as const;
