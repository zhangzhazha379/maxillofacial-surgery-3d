"""Render orthographic reference views (three.js frame meshes) for landmark checking.
usage: blender -b -P bl_views.py -- <mesh_dir> <out_dir> <views.json>"""
import bpy, glob, os, sys, json
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--')+1:]
SRC, OUT, VJ = a[0], a[1], a[2]
views = json.load(open(VJ))
bpy.ops.wm.read_factory_settings(use_empty=True)
for f in sorted(glob.glob(os.path.join(SRC, '*.ply'))):
    if f.endswith('_hi.ply'): continue
    bpy.ops.wm.ply_import(filepath=f, forward_axis='Y', up_axis='Z')
    bpy.ops.object.shade_smooth()
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'SINGLE'
sc.display.shading.single_color = (0.86, 0.83, 0.76); sc.display.shading.show_cavity = True
sc.render.resolution_x = 1000; sc.render.resolution_y = 1000
cd = bpy.data.cameras.new('cam'); cd.type = 'ORTHO'
cam = bpy.data.objects.new('cam', cd); sc.collection.objects.link(cam); sc.camera = cam
cd.clip_start = 1; cd.clip_end = 5000
for v in views:
    d = Vector(v['dir']).normalized(); c = Vector(v['center'])
    up = Vector((0, 1, 0)) if abs(d.y) < 0.95 else Vector((0, 0, 1))
    zc = d; xc = up.cross(zc).normalized(); yc = zc.cross(xc)
    cam.rotation_euler = Matrix((xc, yc, zc)).transposed().to_euler()
    cam.location = c + d * 1000
    cd.ortho_scale = v['scale']
    if 'clip' in v: cd.clip_start = 1000 - v['clip'][1]; cd.clip_end = 1000 - v['clip'][0]
    else: cd.clip_start = 1; cd.clip_end = 5000
    sc.render.filepath = os.path.join(OUT, v['name'] + '.png')
    bpy.ops.render.render(write_still=True)
    v['right'] = list(xc); v['up'] = list(yc)
json.dump(views, open(os.path.join(OUT, 'views_out.json'), 'w'), indent=1)
