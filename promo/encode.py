"""Puts the frames and the score together as an H.264 film, with the encoder inside Blender.
blender -b --factory-startup -P encode.py -- <frames> <score.wav> <out.mp4> [first] [last] [small] [fps=60]
The film gets the size of its frames; `small` makes it 1280 x 720 and about 27 MB."""
import sys
from pathlib import Path
import bpy

args = sys.argv[sys.argv.index('--') + 1:]
small = 'small' in args; rate = next((int(a[4:]) for a in args if a.startswith('fps=')), 30); args = [a for a in args if a != 'small' and not a.startswith('fps=')]
frames = sorted([*Path(args[0]).glob('*.png'), *Path(args[0]).glob('*.jpg')]); first, last = (int(args[3]), int(args[4])) if len(args) > 4 else (0, len(frames) - 1); frames = frames[first:last + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; render = scene.render
render.resolution_x, render.resolution_y, render.resolution_percentage, render.fps, render.fps_base = *((1280, 720) if small else bpy.data.images.load(str(frames[0])).size), 100, rate, 1
scene.view_settings.view_transform, scene.view_settings.look = 'Standard', 'None'; scene.display_settings.display_device = 'sRGB'; scene.sequencer_colorspace_settings.name = 'sRGB'
scene.frame_start, scene.frame_end = 1, len(frames)
editor = scene.sequence_editor_create(); strips = editor.strips if hasattr(editor, 'strips') else editor.sequences
strip = strips.new_image('film', str(frames[0]), 1, 1, fit_method='FIT')
for frame in frames[1:]: strip.elements.append(frame.name)
strip.frame_final_duration = len(frames)
sound = strips.new_sound('score', args[1], 2, 1 - first)
if first: sound.frame_offset_start = first
image = render.image_settings
if hasattr(image, 'media_type'): image.media_type = 'VIDEO'
image.file_format = 'FFMPEG'
video = render.ffmpeg; video.format, video.codec, video.constant_rate_factor, video.ffmpeg_preset, video.gopsize = 'MPEG4', 'H264', 'MEDIUM' if small else 'HIGH' if render.resolution_x > 1920 else 'PERC_LOSSLESS', 'GOOD', rate
if small: video.constant_rate_factor, video.ffmpeg_preset = 'NONE', 'BEST'; video.video_bitrate = int(26.5e6 * 8 / 1000 / (len(frames) / rate)) - 160; video.maxrate, video.minrate, video.buffersize = video.video_bitrate * 3, 0, video.video_bitrate * 4      # always small enough to send to a phone
video.audio_codec, video.audio_bitrate, video.audio_mixrate, video.audio_channels = 'AAC', 160 if small else 320, 48000, 'STEREO'
render.use_sequencer, render.use_compositing, render.use_file_extension = True, False, False
render.filepath = args[2]
bpy.ops.render.render(animation=True)
print('wrote', args[2], Path(args[2]).stat().st_size)
