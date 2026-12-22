let moduleDraw = null;
let moduleError = '';

if (location.protocol === 'file:') {
  moduleError = 'This tab needs a web server. It can’t load from a file.';
} else {
  import('./gyroid-resonance.js')
    .then(m => { moduleDraw = m.draw; })
    .catch(err => {
      console.error(err);
      moduleError = 'This tab failed to load. See the console.';
    });
}
