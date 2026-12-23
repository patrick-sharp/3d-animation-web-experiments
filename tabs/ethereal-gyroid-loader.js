const etherealGyroid = {
  type: "nullGraph",
  name: "Ethereal Gyroid",
  fn: null, // populated later
  frameId: null,
};

if (location.protocol === "file:") {
  console.error(
    new Error("This tab needs a web server. It can’t load from a file."),
  );
} else {
  import("./ethereal-gyroid.js")
    .then((m) => {
      etherealGyroid.fn = m.draw;
    })
    .catch((err) => {
      console.error(err);
      setErrorBanner(err);
    });
}
