"""从同一份精简几何出发，构建蓝鲸资产。"""
import sys,os
from pathlib import Path
from types import SimpleNamespace
import bpy
base=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(base/'studio'))
import build
args=SimpleNamespace(portrait_only=(),actor=None,layout=Path(os.environ['STUDIO_TMP'])/'blender-tmp/layout.json',porthole=True,out=base/'studio/models')
if __name__=='__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build.make('plush',args)
    build.export('plush',args)
