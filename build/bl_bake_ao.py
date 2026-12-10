"""Bake per-vertex ambient occlusion in Blender (Cycles) for the skull meshes.
usage: blender -b -P bl_bake_ao.py -- <out_dir> <ply1> <ply2> ..."""
import bpy, numpy as np, os, sys
a = sys.argv[sys.argv.index('--') + 1:]
out_dir, files = a[0], a[1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
objs = []
for f in files:
    bpy.ops.wm.ply_import(filepath=f, forward_axis='Y', up_axis='Z')
    ob = bpy.context.selected_objects[0]
    ob.name = os.path.splitext(os.path.basename(f))[0]
    bpy.ops.object.shade_smooth()
    objs.append(ob)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 64
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for dev_type in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
        try:
            prefs.compute_device_type = dev_type; prefs.get_devices()
            if any(d.type == dev_type for d in prefs.devices):
                for d in prefs.devices: d.use = True
                sc.cycles.device = 'GPU'; print('using', dev_type); break
        except Exception: pass
except Exception as e:
    print('gpu setup failed', e)
w = bpy.data.worlds.new('W'); sc.world = w
w.light_settings.distance = 9.0
for ob in objs:
    me = ob.data
    me.color_attributes.new('ao', 'BYTE_COLOR', 'POINT')
    me.color_attributes.active_color = me.color_attributes['ao']
    mat = bpy.data.materials.new(ob.name + '_m'); mat.use_nodes = True; me.materials.append(mat)
bpy.ops.object.select_all(action='DESELECT')
for ob in objs: ob.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
for ob in objs:
    me = ob.data; ca = me.color_attributes['ao']
    col = np.zeros(len(ca.data) * 4, np.float32); ca.data.foreach_get('color', col)
    co = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    np.save(os.path.join(out_dir, ob.name + '_ao.npy'), col.reshape(-1, 4)[:, 0])
    np.save(os.path.join(out_dir, ob.name + '_co.npy'), co.reshape(-1, 3))
    print('baked', ob.name, len(me.vertices), float(col.reshape(-1, 4)[:, 0].mean()))
