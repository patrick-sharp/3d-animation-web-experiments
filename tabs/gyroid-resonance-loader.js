const gyroidResonance = {
  type: "nullGraph",
  name: "Gyroid resonance",
  fn: null,
  frameId: null,
};

if (location.protocol === "file:") {
  console.error(
    new Error("This tab needs a web server. It can’t load from a file."),
  );
} else {
  import("./gyroid-resonance.js")
    .then((m) => {
      gyroidResonance.fn = m.draw;
    })
    .catch((err) => {
      console.error(err);
      setErrorBanner(err);
    });
}
