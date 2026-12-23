First, install dependencies:

brew install python@3
brew install biome
brew install npm
npm install -g typescript@6 typescript-language-server

Start the server:

sh start.sh

Then navigate to localhost:8000

If you'r changing the wgsl shaders, make sure to "disable cache" in
the network tab of your browser. Otherwise the existing shader code
will be cached and you won't see your change.

Credit:
Many of these examples are from NullGraph
https://null-graph.web.app/
https://github.com/flarelink-in/NullGraph-Test-Engine/tree/main
