"use strict";

const esm = require("./index.mjs");
const CompressImagesAll = esm.CompressImagesAll || esm.default || esm;
CompressImagesAll.CompressImagesAll = CompressImagesAll;
CompressImagesAll.default = CompressImagesAll;

module.exports = CompressImagesAll;
