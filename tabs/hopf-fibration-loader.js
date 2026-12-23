const hopfFibration = {
  type: "nullGraph",
  name: "Hopf fibration",
  fn: null, // populated later
  frameId: null,
};

if (location.protocol === "file:") {
  console.error(
    new Error("This tab needs a web server. It can’t load from a file."),
  );
} else {
  import("./hopf-fibration.js")
    .then((m) => {
      hopfFibration.fn = m.draw;
    })
    .catch((err) => {
      console.error(err);
      setErrorBanner(err);
    });
}
