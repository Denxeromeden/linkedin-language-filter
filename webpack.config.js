const webpack = require("webpack");

module.exports = (env) => ({
  entry: "./entry.js",
  plugins: [
    new webpack.DefinePlugin({
      __DEBUG__: JSON.stringify(Boolean(env && env.debug)),
    }),
  ],
});
