# Tube Media — Blender scene script: renders the share cards for the sky pages.
#
# Run headless (the GitHub Action does this, no UI needed):
#   blender --background --python scripts/blender/render_og.py -- images/og
#
# Every scene is built from primitives and procedural shaders only (no external
# textures), so a clean runner needs nothing but Blender itself.
import os
import sys

import bpy
from mathutils import Vector

OUT_DIR = "images/og"
args = sys.argv
if "--" in args:
    rest = args[args.index("--") + 1:]
    if rest:
        OUT_DIR = rest[0]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_input(node, name, value):
    """Set a shader input when that Blender version has it (names moved in 4.0)."""
    if name in node.inputs:
        node.inputs[name].default_value = value


def new_material(name, color=(0.8, 0.8, 0.8, 1.0), rough=0.6, metallic=0.0,
                 emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_input(bsdf, "Base Color", color)
    set_input(bsdf, "Roughness", rough)
    set_input(bsdf, "Metallic", metallic)
    if emission is not None:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emission
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = emission
        set_input(bsdf, "Emission Strength", emission_strength)
    return mat


def banded_material(name, color_a, color_b, scale=2.0, distortion=1.5, rough=0.7):
    """A gas-giant look: wave bands bent by distortion, mapped to two colours."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "Z"
    wave.inputs["Scale"].default_value = scale
    wave.inputs["Distortion"].default_value = distortion
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = color_a
    ramp.color_ramp.elements[1].color = color_b
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    set_input(bsdf, "Roughness", rough)
    return mat


def noisy_material(name, color_a, color_b, scale=3.0, rough=0.75):
    """A rocky look: noise into a colour ramp for mottled continents or craters."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 6.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.42
    ramp.color_ramp.elements[0].color = color_a
    ramp.color_ramp.elements[1].position = 0.58
    ramp.color_ramp.elements[1].color = color_b
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    set_input(bsdf, "Roughness", rough)
    return mat


def sphere(name, location, radius, material, segments=64, rings=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings,
                                         radius=radius, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def ring(name, location, radius, thickness, material, rotation=(1.25, 0.0, 0.0)):
    """A flat ring: a torus squashed on its own axis, turned to face the camera."""
    bpy.ops.mesh.primitive_torus_add(location=location, major_radius=radius,
                                     minor_radius=thickness, major_segments=96,
                                     minor_segments=24)
    obj = bpy.context.object
    obj.name = name
    obj.scale = (1.0, 1.0, 0.02)
    obj.rotation_euler = rotation
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def sun_light(direction_degrees=-90.0, energy=5.0, color=(1.0, 0.95, 0.86)):
    """A sun lamp: parallel light, so every planet is lit the same however far
    it sits from the Sun (a point light drops off and leaves the outer planets
    black). direction_degrees turns it around the up axis."""
    data = bpy.data.lights.new(name="KeySun", type="SUN")
    data.energy = energy
    data.color = color
    data.angle = 0.06
    obj = bpy.data.objects.new("KeySun", data)
    # a sun lamp shines along its local -Z: tilt it from straight down to the
    # side, then swing it round to come from the Sun's side of the frame
    obj.rotation_euler = (0.0, -1.5707963, direction_degrees * 3.14159265 / 180.0)
    bpy.context.collection.objects.link(obj)
    return obj


def fill_light(energy=0.5, color=(0.35, 0.45, 0.75)):
    """A weak cool light from the camera side so the shadowed side of a planet
    still reads as a sphere instead of a hole in the background."""
    data = bpy.data.lights.new(name="Fill", type="SUN")
    data.energy = energy
    data.color = color
    data.angle = 0.5
    obj = bpy.data.objects.new("Fill", data)
    obj.rotation_euler = (1.15, 0.0, 0.4)
    bpy.context.collection.objects.link(obj)
    return obj


def world(dark=(0.004, 0.005, 0.018, 1.0), strength=1.0):
    w = bpy.data.worlds.new("Space")
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = dark
        bg.inputs["Strength"].default_value = strength
    bpy.context.scene.world = w


def camera(location, target, lens=42.0):
    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = lens
    cam = bpy.data.objects.new("Camera", cam_data)
    cam.location = location
    bpy.context.collection.objects.link(cam)
    empty = bpy.data.objects.new("Aim", None)
    empty.location = target
    bpy.context.collection.objects.link(empty)
    con = cam.constraints.new("TRACK_TO")
    con.target = empty
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"
    bpy.context.scene.camera = cam
    return cam


def render_setup(width=1200, height=630, samples=48):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    try:
        sc.cycles.use_denoising = True
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    sc.render.resolution_x = width
    sc.render.resolution_y = height
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.film_transparent = False
    sc.render.threads_mode = "AUTO"
    return sc


def render_to(name):
    path = os.path.join(OUT_DIR, name)
    os.makedirs(OUT_DIR, exist_ok=True)
    sc = bpy.context.scene
    sc.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)
    print("[blender] wrote " + sc.render.filepath)


# --------------------------------------------------------------------------
# 1. the solar system card: the Sun and the eight planets in a line, Saturn's
#    rings, lit from the Sun on the left
# --------------------------------------------------------------------------
def scene_solar_system():
    reset()
    world((0.003, 0.004, 0.015, 1.0))
    sun_mat = new_material("Sun", (1.0, 0.55, 0.14, 1.0), rough=0.4,
                           emission=(1.0, 0.52, 0.12, 1.0), emission_strength=4.2)
    sphere("Sun", (-6.4, 0.0, 0.25), 2.1, sun_mat, segments=96, rings=48)
    sun_light(energy=5.2)
    fill_light(0.45)

    planets = [
        ("Mercury", -3.6, 0.15, 0.30, noisy_material("Mercury", (0.24, 0.22, 0.20, 1), (0.52, 0.48, 0.44, 1), 7.0)),
        ("Venus", -2.5, -0.55, 0.45, noisy_material("Venus", (0.72, 0.55, 0.28, 1), (0.95, 0.84, 0.58, 1), 4.0)),
        ("Earth", -1.1, 0.35, 0.50, noisy_material("Earth", (0.05, 0.22, 0.55, 1), (0.16, 0.52, 0.24, 1), 2.2)),
        ("Mars", 0.3, -0.45, 0.38, noisy_material("Mars", (0.48, 0.16, 0.07, 1), (0.85, 0.42, 0.20, 1), 5.0)),
        ("Jupiter", 2.1, 0.30, 1.15, banded_material("Jupiter", (0.62, 0.42, 0.24, 1), (0.93, 0.84, 0.68, 1), 2.6, 2.2)),
        ("Saturn", 4.5, -0.20, 0.95, banded_material("Saturn", (0.72, 0.60, 0.36, 1), (0.95, 0.88, 0.66, 1), 2.0, 1.0)),
        ("Uranus", 6.4, 0.25, 0.62, new_material("Uranus", (0.52, 0.82, 0.86, 1.0), rough=0.5)),
        ("Neptune", 7.8, -0.30, 0.60, new_material("Neptune", (0.12, 0.28, 0.78, 1.0), rough=0.5)),
    ]
    for name, x, z, r, mat in planets:
        sphere(name, (x, 0.0, z), r, mat)
        if name == "Saturn":
            # facing the camera enough to read as a ring, tilted off the ecliptic
            ring("SaturnRing", (x, 0.0, z), r * 1.72, r * 0.34,
                 new_material("Ring", (0.90, 0.80, 0.60, 1.0), rough=0.75),
                 rotation=(1.24, 0.0, 0.32))

    camera((0.6, -21.0, 3.2), (0.6, 0.0, 0.0), lens=52.0)
    render_setup(1200, 630, samples=56)
    render_to("3d-solar-system.png")


# --------------------------------------------------------------------------
# 2. the Moon card: the Moon close up, Earth small behind it
# --------------------------------------------------------------------------
def scene_moon():
    reset()
    world((0.002, 0.003, 0.010, 1.0))
    moon_mat = noisy_material("Moon", (0.30, 0.29, 0.28, 1), (0.78, 0.76, 0.72, 1), 6.0, rough=0.9)
    sphere("Moon", (0.9, 0.0, 0.0), 1.85, moon_mat, segments=96, rings=48)
    earth_mat = noisy_material("Earth", (0.04, 0.20, 0.52, 1), (0.18, 0.55, 0.30, 1), 2.0)
    sphere("Earth", (-3.4, 3.4, 0.9), 1.25, earth_mat, segments=96, rings=48)
    sun_light(direction_degrees=25.0, energy=4.6)
    fill_light(0.35)
    camera((1.4, -9.4, 1.1), (0.4, 0.2, 0.1), lens=58.0)
    render_setup(1200, 630, samples=56)
    render_to("sky-moon.png")


# --------------------------------------------------------------------------
# 3. the sky card: Earth with its Moon on an orbit that passes behind it
# --------------------------------------------------------------------------
def scene_sky():
    reset()
    world((0.003, 0.004, 0.014, 1.0))
    earth_mat = noisy_material("Earth", (0.03, 0.19, 0.50, 1), (0.16, 0.54, 0.28, 1), 1.9)
    sphere("Earth", (0.0, 0.0, 0.0), 2.3, earth_mat, segments=96, rings=48)
    moon_mat = noisy_material("Moon", (0.34, 0.33, 0.32, 1), (0.80, 0.78, 0.74, 1), 6.0)
    sphere("Moon", (5.1, 2.4, 0.7), 0.62, moon_mat)
    # the orbit ring sits behind Earth (further from the camera) and swings
    # round the planet so it reads as an orbit, not a wire across the face
    ring("Orbit", (0.0, 1.6, 0.0), 6.2, 0.045,
         new_material("OrbitLine", (0.55, 0.75, 1.0, 1.0), rough=0.4,
                      emission=(0.45, 0.65, 1.0, 1.0), emission_strength=1.4),
         rotation=(1.32, 0.0, 0.12))
    sun_light(direction_degrees=35.0, energy=5.0)
    fill_light(0.55)
    camera((0.8, -12.5, 2.4), (0.2, 0.0, 0.0), lens=50.0)
    render_setup(1200, 630, samples=56)
    render_to("sky.png")


scene_solar_system()
scene_moon()
scene_sky()
print("[blender] done")
