"""Turn the Meshy character into a small web model.

  blender -b --python assistant/scripts/prepare-character.py -- <folder with the unzipped FBX> <out.glb>

The source is ~610k triangles. The avatar is shown at ~150px, so ~5% of that is plenty,
and the normal map is dropped. Head, hat and eye motion is done in avatar/avatar.js.
"""
import bpy, glob, os, sys

src, out = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
fbx = glob.glob(os.path.join(src, "**", "*.fbx"), recursive=True)[0]
bpy.ops.import_scene.fbx(filepath=fbx)
obj = next(o for o in bpy.data.objects if o.type == "MESH")
bpy.context.view_layer.objects.active = obj
obj.select_set(True)

mod = obj.modifiers.new("web", "DECIMATE")
mod.ratio = 0.055
bpy.ops.object.modifier_apply(modifier="web")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

def image(suffix, size, data=False):
    img = bpy.data.images.load(fbx.replace(".fbx", suffix + ".png"))
    if data:  # changing the colour space reloads the file, so scale afterwards
        img.colorspace_settings.name = "Non-Color"
    img.scale(size, size)
    return img

mat = bpy.data.materials.new("Novi")
mat.use_nodes = True
nodes, links = mat.node_tree.nodes, mat.node_tree.links
bsdf = nodes["Principled BSDF"]
bsdf.inputs["Metallic"].default_value = 0
base = nodes.new("ShaderNodeTexImage"); base.image = image("", 1024)
rough = nodes.new("ShaderNodeTexImage"); rough.image = image("_roughness", 512, True)
sep = nodes.new("ShaderNodeSeparateColor")
links.new(base.outputs["Color"], bsdf.inputs["Base Color"])
links.new(rough.outputs["Color"], sep.inputs["Color"])
links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
obj.data.materials.clear()
obj.data.materials.append(mat)
obj.name = obj.data.name = "Novi"

bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True,
                          export_image_format="WEBP", export_image_quality=82,
                          export_animations=False)
print("TRIS", len(obj.data.loop_triangles) or len(obj.data.polygons))
