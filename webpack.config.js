const webpack = require("webpack");

module.exports = (env) => ({
  entry: {
    main: "./entry.js",
    background: "./src/background.js",
  },
  output: {
    filename: "[name].js",
  },
  plugins: [
    new webpack.DefinePlugin({
      __DEBUG__: JSON.stringify(Boolean(env && env.debug)),
    }),
  ],
});
