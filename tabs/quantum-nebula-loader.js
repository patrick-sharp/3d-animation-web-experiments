const quantumNebula = {
  type: "nullGraph",
  name: "Quantum nebula",
  fn: null, // populated later
};

if (location.protocol === "file:") {
  console.error(
    new Error("This tab needs a web server. It can’t load from a file."),
  );
} else {
  import("./quantum-nebula.js")
    .then((m) => {
      quantumNebula.fn = m.draw;
    })
    .catch((err) => {
      console.error(err);
      setErrorBanner(err);
    });
}
