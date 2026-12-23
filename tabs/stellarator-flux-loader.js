const stellaratorFlux = {
  type: "nullGraph",
  name: "Stellarator flux",
  fn: null, // populated later
  frameId: null,
};

if (location.protocol === "file:") {
  console.error(
    new Error("This tab needs a web server. It can’t load from a file."),
  );
} else {
  import("./stellarator-flux.js")
    .then((m) => {
      stellaratorFlux.fn = m.draw;
    })
    .catch((err) => {
      console.error(err);
      setErrorBanner(err);
    });
}
