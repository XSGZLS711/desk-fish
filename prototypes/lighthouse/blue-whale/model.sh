#!/bin/sh
set -eu
test -n "$STUDIO_TMP"
studio_home="$STUDIO_TMP/blender-home"
studio_tmp="$STUDIO_TMP/blender-tmp"
mkdir -p "$studio_home" "$studio_tmp"
export XDG_CACHE_HOME="$studio_home/cache" BLENDER_USER_CONFIG="$studio_home/config" BLENDER_USER_SCRIPTS="$studio_home/scripts" BLENDER_USER_DATAFILES="$studio_home/data"
export PYTHONDONTWRITEBYTECODE=1 VECLIB_MAXIMUM_THREADS=4 OPENBLAS_NUM_THREADS=4 OMP_NUM_THREADS=4
HOME="$studio_home" TMPDIR="$studio_tmp" /bin/sh "$DESK_SOURCE/docs/blender/tripo/background.sh" --offline-mode --python "$PWD/blue-whale/$1.py" -- "$@"
