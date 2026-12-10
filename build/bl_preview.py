import bpy, glob, os, sys
from mathutils import Vector
args = sys.argv[sys.argv.index('--')+1:]
SRC, OUT, TAG = args[0], args[1], args[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
for f in sorted(glob.glob(os.path.join(SRC,'*.ply'))):
    b = os.path.basename(f)
    if b.endswith('_hi.ply'): continue
    bpy.ops.wm.ply_import(filepath=f, forward_axis='Y', up_axis='Z')
    ob = bpy.context.selected_objects[0]
    bpy.ops.object.shade_smooth()
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'
sc.display.shading.color_type = 'SINGLE'
sc.display.shading.single_color = (0.85,0.82,0.75)
sc.display.shading.show_cavity = True
sc.render.resolution_x = 1000; sc.render.resolution_y = 1000
cam_data = bpy.data.cameras.new('cam'); cam_data.type='ORTHO'; cam_data.ortho_scale = float(args[3]) if len(args)>3 else 230
cam = bpy.data.objects.new('cam', cam_data); sc.collection.objects.link(cam); sc.camera = cam
center = Vector([float(x) for x in args[4].split(',')]) if len(args)>4 else Vector((0,30,15))
# three frame: y up, z anterior, x patient-left
views = {'front':Vector((0,0,1)),'left':Vector((1,0,0)),'right':Vector((-1,0,0)),'obl':Vector((0.75,-0.1,0.65)),'below':Vector((0,-1,0.35))}
for name, d in views.items():
    d = d.normalized()
    cam.location = center + d*600
    from mathutils import Matrix
    up = Vector((0,1,0)) if abs(d.y) < 0.95 else Vector((0,0,1))
    zc = d; xc = up.cross(zc).normalized(); yc = zc.cross(xc)
    M = Matrix((xc, yc, zc)).transposed()
    cam.rotation_euler = M.to_euler()
    sc.render.filepath = os.path.join(OUT, f'{TAG}_{name}.png')
    bpy.ops.render.render(write_still=True)
