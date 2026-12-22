"""只在 Blender 后台执行。用母版骨骼生成单帧姿势，重读并逐关节对照桌边样本。"""
import argparse
import base64
import json
from pathlib import Path
import sys
import tempfile

import bpy
from bpy_extras import anim_utils
from mathutils import Matrix, Quaternion, Vector
from pose_library import pose_creation, pose_usage

HERE = Path(__file__).resolve().parent
MASTER = HERE.parent / "standing" / "jiujiu-h35.blend"
LIBRARY = HERE / "v2" / "jiujiu-gestures.blend"
CATALOGS = {}
for line in (HERE / "blender_assets.cats.txt").read_text(encoding="utf-8").splitlines():
    if line.count(":") == 2:
        uid, _, label = line.split(":")
        CATALOGS[label] = uid


def load_rig(test=False):
    # 生成时只读原骨架。回读时另带手臂与指尖，检查实际蒙皮后的左右手。
    with bpy.data.libraries.load(str(MASTER), link=False) as (_, dst):
        dst.objects = ["啾啾  |  姿势控制"]
        if test:
            dst.objects += ["30  右臂和手", "31  左臂和手", "35  左指末节", "38  右指末节"]
    rig = dst.objects[0]
    assert rig.type == "ARMATURE" and len(rig.pose.bones) == 47
    for obj in dst.objects:
        bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    if test:
        bpy.context.scene.frame_set(120)
    else:
        rig.animation_data_clear()
    bpy.context.view_layer.update()
    return rig


def channels(action):
    return anim_utils.action_get_channelbag_for_slot(action, action.slots[0])


def create(rig, sample, image):
    joints = sample["joints"]
    for name, joint in joints.items():
        q = Quaternion(joint["rotation"]).normalized()
        if q.w < 0:
            q.negate()
        rig.pose.bones[name].rotation_quaternion = q
    # 用随 Blender 安装的姿势库建立分组与插槽，只留旋转，防止覆盖原有位移、缩放。
    params = pose_creation.PoseCreationParams(rig, None, None, 1, frozenset(joints), sample["name"])
    action = pose_creation.PoseActionCreator(params).create()
    bag = channels(action)
    for curve in reversed(list(bag.fcurves)):
        if not curve.data_path.endswith(".rotation_quaternion"):
            bag.fcurves.remove(curve)
    action.asset_mark()
    meta = action.asset_data
    meta.author = "desk-fish"
    meta.copyright = "Jiujiu | PC2005-cloud/dsh-pet · @上善无形 · @ZipZipPipe"
    meta.license = "CC BY-NC-SA 4.0"
    category = sample["category"]
    meta.catalog_id = CATALOGS[category]
    scope = "仅指节" if sample.get("sides") else "双臂、手腕、指节、脊柱与头"
    meta.description = (f"{scope}，共 {len(joints)} 根骨骼。取自 {sample['activity']} "
                        f"{sample['time']:.2f} 秒。预览中的道具和表情另配。")
    for tag in ("啾啾", "H3.5", category, sample["activity"], "手指" if sample.get("sides") else "上身"):
        meta.tags.new(tag)
    image.write_bytes(base64.b64decode(sample["png"], validate=True))
    with bpy.context.temp_override(id=action):
        loaded = bpy.ops.ed.lib_id_load_custom_preview(filepath=str(image))
        assert loaded == {"FINISHED"}
    return action


def save(samples, folder, target):
    rig = load_rig()
    actions = {create(rig, s, folder / f"{i}.png") for i, s in enumerate(samples)}
    # 只把动作带到新空场景中，不复制原件网格、相机、原时间线或任何用户偏好。
    temp = folder / "actions.blend"
    bpy.data.libraries.write(str(temp), actions, compress=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(temp), link=False, assets_only=True) as (src, dst):
        dst.actions = src.actions
    bpy.context.scene.name = "啾啾手势"
    bpy.context.workspace.name = "啾啾手势"
    area = next(a for a in bpy.context.screen.areas if a.type == "VIEW_3D")
    area.ui_type = "ASSETS"
    bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=True, copy=True)


def to_blender(v):
    # 桌边场景的 Y 轴向上，母版的 Z 轴向上。只在比较世界坐标时转轴。
    return Vector((v[0], -v[2], v[1]))


def verify_sides(rig, actions):
    # 先只改左手指节，再只选右臂套用双手姿势。另一侧所有网格顶点都应原地不动。
    meshes = [obj for obj in rig.children if obj.type == "MESH"]
    assert len(meshes) == 4
    graph = bpy.context.evaluated_depsgraph_get()

    def apply(name):
        rig.pose.apply_pose_from_action(actions[name], evaluation_time=1)
        bpy.context.view_layer.update()
        return {obj.name: [v.co.copy() for v in obj.evaluated_get(graph).data.vertices] for obj in meshes}

    def check(a, b, moving):
        for name in a:
            change = max((x - y).length for x, y in zip(a[name], b[name]))
            if moving in name:
                assert change > .005, (name, change)
            else:
                assert change < .00001, (name, change)

    bpy.ops.pose.select_all(action="DESELECT")
    check(apply("02B · 掩嘴哈欠"), apply("指形 · 左手揉眼"), "左")
    both = apply("10B · 朝外分享")
    for bone in rig.pose.bones:
        bone.select = bone.name.endswith(".R")
    check(both, apply("18B · 举手欢呼"), "右")
    print(f"单侧复用通过 · {sum(map(len, both.values()))} 个原手臂与指尖顶点")


def verify(samples, file):
    bpy.ops.wm.open_mainfile(filepath=str(file), load_ui=True, use_scripts=False)
    assert any(a.ui_type == "ASSETS" for a in bpy.context.screen.areas)
    assert not (bpy.data.objects or bpy.data.meshes or bpy.data.armatures or bpy.data.texts)
    assert not bpy.utils.blend_paths(absolute=True)
    assert len({hash(tuple(a.preview.image_pixels)) for a in bpy.data.actions}) == len(samples)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(file), link=False, assets_only=True) as (src, _):
        names = [{"name": name} for name in src.actions]
    bpy.ops.wm.append(directory=str(file) + "/Action/", files=names, clear_asset_data=False)
    actions = {a.name: a for a in bpy.data.actions if a.asset_data}
    assert len(actions) == len(samples)
    full = {(s["activity"], s["time"]): actions[s["name"]] for s in samples if not s.get("sides")}
    rig = load_rig(test=True)
    bpy.ops.object.mode_set(mode="POSE")
    worst_head = worst_axis = 0
    count = fingers = 0
    for sample in samples:
        action = actions[sample["name"]]
        category, joints = sample["category"], sample["joints"]
        meta = action.asset_data
        assert meta and meta.catalog_id == CATALOGS[category] and meta.description
        assert category in meta.tags and sample["activity"] in meta.tags
        assert action.preview.is_image_custom and action.preview.image_size[:] == (256, 256)
        assert len(action.slots) == 1 and action.slots[0].target_id_type == "OBJECT"
        curves = channels(action).fcurves
        assert len(curves) == 4 * len(joints) and action.frame_range[:] == (1, 1)
        assert all(c.data_path.endswith(".rotation_quaternion") and len(c.keyframe_points) == 1 for c in curves)
        for bone in rig.pose.bones:
            bone.select = False
            bone.matrix_basis = Matrix.Identity(4)
        if sample.get("sides"):
            # 先还原同帧手腕，再把指骨清零。只套指形也必须让每个指节回到原来的方向。
            rig.pose.apply_pose_from_action(full[sample["activity"], sample["time"]], evaluation_time=1)
            for name in joints:
                rig.pose.bones[name].rotation_quaternion.identity()
        keep = {b.name: b.rotation_quaternion[:] for b in rig.pose.bones if b.name not in joints}
        pose_usage.select_bones(rig, action, select=True, flipped=False)
        assert {b.name for b in rig.pose.bones if b.select} == set(joints)
        rig.pose.apply_pose_from_action(action, evaluation_time=1)
        bpy.context.view_layer.update()
        assert all(rig.pose.bones[name].rotation_quaternion[:] == q for name, q in keep.items())
        for name, reference in joints.items():
            bone = rig.pose.bones[name]
            head = (bone.head - to_blender(reference["head"])).length
            along = (bone.y_axis.normalized() - to_blender(reference["along"])).length
            across = (bone.x_axis.normalized() - to_blender(reference["across"])).length
            worst_head = max(worst_head, head)
            worst_axis = max(worst_axis, along, across)
            assert max(head, along, across) < 0.00005, (action.name, name, head, along, across)
            count += 1
            fingers += ".0" in name
        print(f"{action.name} · {category} · {len(joints)} 骨骼 · {len(curves)} 曲线")
    verify_sides(rig, actions)
    print(f"验证通过 · {len(actions)} 姿势 · {count} 骨骼取样（含 {fingers} 指节）· 0 物件 · 0 外链")
    print(f"最大头点距离 {worst_head:.8f} · 最大单位轴向量差 {worst_axis:.8f}")


if __name__ == "__main__":
    if not bpy.app.background:
        raise RuntimeError("请用独立的后台 Blender 运行，避免切换正在编辑的工程")
    parser = argparse.ArgumentParser()
    parser.add_argument("samples", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    captured = json.loads(args.samples.read_text(encoding="utf-8"))
    samples = captured["samples"]
    if args.check:
        verify(samples, LIBRARY)
    else:
        # 回读成功后才替换成品。构建失败不影响已有文件。
        with tempfile.TemporaryDirectory(dir=HERE) as workspace:
            folder = Path(workspace)
            result = folder / LIBRARY.name
            save(samples, folder, result)
            verify(samples, result)
            preview = folder / "index.webp"
            preview.write_bytes(base64.b64decode(captured["index"], validate=True))
            LIBRARY.parent.mkdir(exist_ok=True)
            (LIBRARY.parent / "blender_assets.cats.txt").write_bytes((HERE / "blender_assets.cats.txt").read_bytes())
            preview.replace(LIBRARY.parent / preview.name)
            result.replace(LIBRARY)
