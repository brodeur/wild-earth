#!/bin/bash
# Phase 2 driver: one paid run for the species named, then the new jobs' ignored files copied to the main checkout.
#   scratch/lamar-models/run.sh <name> <budget> <codes> [extra fauna_models args]
cd "$(dirname "$0")/../.." || exit 1
name=$1; budget=$2; codes=$3; shift 3
log=scratch/lamar-models/logs/$name.log
arch -arm64 .venv/bin/python -m pipeline.fauna_models utm12n_557_4964 --budget "$budget" --reserve 300 --codes "$codes" "$@" > "$log" 2>&1
echo "exit $?" >> "$log"
scratch/lamar-models/sync.sh >> "$log" 2>&1
