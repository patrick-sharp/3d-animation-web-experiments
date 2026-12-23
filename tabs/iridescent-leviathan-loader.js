const iridescentLeviathan = {
  type: "nullGraph",
  name: "Iridescent leviathan",
  fn: null, // populated later
  frameId: null,
};

if (location.protocol === "file:") {
  console.error(
    new Error("This tab needs a web server. It can’t load from a file."),
  );
} else {
  import("./iridescent-leviathan.js")
    .then((m) => {
      iridescentLeviathan.fn = m.draw;
    })
    .catch((err) => {
      console.error(err);
      setErrorBanner(err);
    });
}
