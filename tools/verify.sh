#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
moon version --all
node tools/check-toolchain.mjs
moon check --target all --deny-warn
moon build --target all --release --deny-warn
moon test --target all --deny-warn
moon test --target all --release --deny-warn
moon run examples/quickstart
moon run cmd/main
node tools/compare.mjs
node tools/test-order.mjs
node tools/test-batch.mjs
node tools/test-native.mjs
node tools/test-models.mjs
node demo/build.mjs
