"""
generate_component_images.py
Generates photo-realistic, high-resolution PNG images for all ArduSim components.
Stores images in img/components/<id>.png.
"""

import os
import math
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT_DIR = os.path.join(os.path.dirname(__file__), '..', 'img', 'components')
os.makedirs(OUT_DIR, exist_ok=True)

SIZE = 180

def create_canvas():
    return Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))

def add_drop_shadow(im, offset=(0, 6), blur=8, shadow_color=(0, 0, 0, 85)):
    alpha = im.split()[3]
    shadow = Image.new('RGBA', im.size, (0, 0, 0, 0))
    shadow_layer = Image.new('RGBA', im.size, shadow_color)
    shadow.paste(shadow_layer, offset, mask=alpha)
    shadow = shadow.filter(ImageFilter.GaussianBlur(blur))
    shadow.alpha_composite(im)
    return shadow

def try_font(size, bold=True):
    try:
        font_names = [
            'C:\\Windows\\Fonts\\consola.ttf',
            'C:\\Windows\\Fonts\\consolab.ttf' if bold else 'C:\\Windows\\Fonts\\consola.ttf',
            'C:\\Windows\\Fonts\\arial.ttf',
            'C:\\Windows\\Fonts\\arialbd.ttf' if bold else 'C:\\Windows\\Fonts\\arial.ttf',
            'C:\\Windows\\Fonts\\segoeui.ttf'
        ]
        for fn in font_names:
            if os.path.exists(fn):
                return ImageFont.truetype(fn, size)
    except Exception:
        pass
    return ImageFont.load_default()

font_xs = try_font(8, False)
font_sm = try_font(10, True)
font_md = try_font(12, True)
font_lg = try_font(14, True)
font_xl = try_font(18, True)

# ----------------- DRAWING HELPERS -----------------

def draw_pcb(draw, bbox, color=(0, 151, 156), radius=8, border=(0, 120, 125)):
    draw.rounded_rectangle(bbox, radius=radius, fill=color, outline=border, width=2)
    # Inner silkscreen trace
    x1, y1, x2, y2 = bbox
    inner = [x1 + 4, y1 + 4, x2 - 4, y2 - 4]
    draw.rounded_rectangle(inner, radius=max(2, radius-3), outline=(255, 255, 255, 40), width=1)
    # Mounting holes
    for hx, hy in [(x1+6, y1+6), (x2-6, y1+6), (x1+6, y2-6), (x2-6, y2-6)]:
        draw.ellipse([hx-3, hy-3, hx+3, hy+3], fill=(218, 165, 32), outline=(150, 110, 20))
        draw.ellipse([hx-1.5, hy-1.5, hx+1.5, hy+1.5], fill=(30, 30, 30))

def draw_usb_b(draw, bbox):
    # Silver USB B receptacle
    x1, y1, x2, y2 = bbox
    draw.rounded_rectangle(bbox, radius=2, fill=(185, 190, 195), outline=(130, 135, 140), width=1)
    draw.rectangle([x1+3, y1+3, x2-3, y2-3], fill=(50, 52, 55))
    draw.rectangle([x1+5, y1+5, x2-5, y1+8], fill=(185, 190, 195))

def draw_barrel_jack(draw, bbox):
    # Black DC power barrel jack
    draw.rounded_rectangle(bbox, radius=3, fill=(35, 36, 38), outline=(60, 62, 65), width=1)
    x1, y1, x2, y2 = bbox
    cx, cy = (x1+x2)/2, (y1+y2)/2
    draw.ellipse([cx-4, cy-4, cx+4, cy+4], fill=(15, 15, 16))
    draw.ellipse([cx-1.5, cy-1.5, cx+1.5, cy+1.5], fill=(180, 160, 50))

def draw_pin_strip(draw, x, y, count, horizontal=True, pitch=6, pin_color=(220, 180, 50)):
    if horizontal:
        w = count * pitch
        draw.rectangle([x, y - 3, x + w, y + 3], fill=(28, 28, 30), outline=(50, 50, 55))
        for i in range(count):
            px = x + i * pitch + pitch / 2
            draw.rectangle([px - 1, y - 6, px + 1, y + 6], fill=pin_color, outline=(170, 130, 30))
    else:
        h = count * pitch
        draw.rectangle([x - 3, y, x + 3, y + h], fill=(28, 28, 30), outline=(50, 50, 55))
        for i in range(count):
            py = y + i * pitch + pitch / 2
            draw.rectangle([x - 6, py - 1, x + 6, py + 1], fill=pin_color, outline=(170, 130, 30))

def draw_dip_ic(draw, bbox, label='IC', pin_count=8):
    x1, y1, x2, y2 = bbox
    pins_per_side = pin_count // 2
    step = (y2 - y1 - 8) / (pins_per_side - 1 if pins_per_side > 1 else 1)
    for i in range(pins_per_side):
        py = y1 + 4 + i * step
        draw.rectangle([x1 - 8, py - 2, x1, py + 2], fill=(200, 205, 210), outline=(130, 135, 140))
        draw.rectangle([x2, py - 2, x2 + 8, py + 2], fill=(200, 205, 210), outline=(130, 135, 140))
    draw.rounded_rectangle([x1, y1, x2, y2], radius=4, fill=(28, 30, 34), outline=(55, 60, 68), width=2)
    cx = (x1 + x2) / 2
    draw.arc([cx - 4, y1 - 4, cx + 4, y1 + 4], 0, 180, fill=(15, 16, 18), width=2)
    draw.ellipse([x1 + 4, y1 + 5, x1 + 7, y1 + 8], fill=(65, 70, 80))
    draw.text((cx, (y1 + y2)/2), label, fill=(230, 235, 240), font=font_sm, anchor='mm')

def draw_led_bulb(draw, cx, cy, color, glow_color, size=32):
    # Leads
    draw.line([cx - 5, cy + size, cx - 5, cy + size + 28], fill=(190, 195, 200), width=3)
    draw.line([cx + 5, cy + size, cx + 5, cy + size + 24], fill=(190, 195, 200), width=3)
    # Plastic base collar
    draw.rectangle([cx - size*0.8, cy + size*0.75, cx + size*0.8, cy + size*0.95], fill=color, outline=glow_color)
    # Dome
    r = size * 0.75
    draw.pieslice([cx - r, cy - r, cx + r, cy + r], 180, 360, fill=color, outline=glow_color, width=2)
    draw.rectangle([cx - r, cy, cx + r, cy + size*0.8], fill=color, outline=glow_color, width=2)
    # Internal anvil & post reflection
    draw.line([cx - 4, cy + size*0.5, cx, cy + size*0.1], fill=(255, 255, 255, 180), width=2)
    draw.line([cx + 4, cy + size*0.5, cx + 2, cy + size*0.2], fill=(255, 255, 255, 140), width=2)
    # Glass highlight shine
    draw.ellipse([cx - r*0.6, cy - r*0.7, cx - r*0.1, cy - r*0.1], fill=(255, 255, 255, 160))

def save(im, comp_id):
    final = add_drop_shadow(im)
    path = os.path.join(OUT_DIR, f"{comp_id}.png")
    final.save(path, 'PNG', optimize=True)
    return path

# ----------------- COMPONENT RENDERERS -----------------

def gen_arduino_uno():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    draw_pcb(draw, [15, 20, 165, 160], color=(0, 135, 142), border=(0, 100, 108))
    # USB Type B and Barrel Jack
    draw_usb_b(draw, [5, 35, 35, 65])
    draw_barrel_jack(draw, [5, 110, 40, 145])
    # Headers top and bottom
    draw_pin_strip(draw, 50, 24, count=14, horizontal=True, pitch=8, pin_color=(220, 180, 50))
    draw_pin_strip(draw, 60, 156, count=12, horizontal=True, pitch=8, pin_color=(220, 180, 50))
    # ATmega328P DIP chip
    draw_dip_ic(draw, [65, 80, 145, 110], label='ATmega328P', pin_count=28)
    # Crystal oscillator
    draw.rounded_rectangle([75, 45, 95, 55], radius=3, fill=(210, 215, 220), outline=(160, 165, 170))
    # Reset button
    draw.rectangle([45, 40, 57, 52], fill=(220, 190, 40))
    draw.ellipse([47, 42, 55, 50], fill=(200, 30, 30))
    # Silkscreen
    draw.text((105, 130), 'ARDUINO', fill=(255, 255, 255, 220), font=font_md, anchor='mm')
    draw.text((105, 142), 'UNO R3', fill=(255, 255, 255, 190), font=font_sm, anchor='mm')
    save(im, 'arduino_uno')

def gen_arduino_nano():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    draw_pcb(draw, [35, 15, 145, 165], color=(0, 120, 130), border=(0, 90, 100), radius=6)
    # Headers on sides
    draw_pin_strip(draw, 38, 25, count=15, horizontal=False, pitch=9, pin_color=(220, 180, 50))
    draw_pin_strip(draw, 142, 25, count=15, horizontal=False, pitch=9, pin_color=(220, 180, 50))
    # Mini USB at top
    draw.rounded_rectangle([70, 8, 110, 25], radius=2, fill=(190, 195, 200), outline=(130, 135, 140))
    # Square TQFP chip
    draw.rectangle([72, 70, 108, 106], fill=(30, 32, 35), outline=(60, 65, 75))
    draw.text((90, 88), 'MEGA', fill=(220, 225, 230), font=font_xs, anchor='mm')
    # Reset button
    draw.rounded_rectangle([82, 42, 98, 56], radius=2, fill=(220, 200, 50))
    draw.ellipse([86, 45, 94, 53], fill=(220, 40, 40))
    draw.text((90, 135), 'NANO', fill=(255, 255, 255, 220), font=font_md, anchor='mm')
    save(im, 'arduino_nano')

def gen_esp32():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    draw_pcb(draw, [35, 15, 145, 165], color=(24, 25, 28), border=(45, 48, 52), radius=6)
    # Side headers
    draw_pin_strip(draw, 38, 25, count=15, horizontal=False, pitch=9, pin_color=(220, 180, 50))
    draw_pin_strip(draw, 142, 25, count=15, horizontal=False, pitch=9, pin_color=(220, 180, 50))
    # Metal RF shield (ESP-WROOM-32)
    draw.rounded_rectangle([52, 20, 128, 85], radius=4, fill=(195, 200, 205), outline=(140, 145, 150))
    # Copper meandering antenna at top of shield
    draw.rectangle([54, 22, 126, 38], fill=(160, 60, 20))
    draw.text((90, 58), 'ESP-WROOM-32', fill=(50, 55, 60), font=font_xs, anchor='mm')
    # Micro USB bottom
    draw.rounded_rectangle([72, 155, 108, 172], radius=2, fill=(190, 195, 200), outline=(130, 135, 140))
    # EN / BOOT buttons
    draw.rectangle([50, 140, 64, 152], fill=(210, 180, 40))
    draw.rectangle([116, 140, 130, 152], fill=(210, 180, 40))
    draw.text((90, 115), 'ESP32', fill=(255, 255, 255, 220), font=font_lg, anchor='mm')
    save(im, 'esp32_devkit_v1')

def gen_pico():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    draw_pcb(draw, [40, 15, 140, 165], color=(0, 125, 60), border=(0, 90, 40), radius=5)
    # Castellated edge pins
    for y in range(25, 155, 7):
        draw.ellipse([36, y, 44, y+5], fill=(218, 165, 32))
        draw.ellipse([136, y, 144, y+5], fill=(218, 165, 32))
    # Metal shield
    draw.rounded_rectangle([60, 55, 120, 105], radius=3, fill=(200, 205, 210), outline=(150, 155, 160))
    draw.text((90, 75), 'RP2350', fill=(50, 55, 60), font=font_sm, anchor='mm')
    # Micro USB
    draw.rounded_rectangle([72, 8, 108, 22], radius=2, fill=(190, 195, 200), outline=(130, 135, 140))
    draw.text((90, 135), 'PICO 2 W', fill=(255, 255, 255, 220), font=font_md, anchor='mm')
    save(im, 'pico2w')

def gen_teensy():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    draw_pcb(draw, [45, 15, 135, 165], color=(20, 22, 24), border=(45, 48, 52), radius=5)
    # Side pins
    draw_pin_strip(draw, 48, 22, count=16, horizontal=False, pitch=8.5, pin_color=(220, 180, 50))
    draw_pin_strip(draw, 132, 22, count=16, horizontal=False, pitch=8.5, pin_color=(220, 180, 50))
    # Micro USB
    draw.rounded_rectangle([72, 8, 108, 22], radius=2, fill=(190, 195, 200))
    # Processor chip
    draw.rectangle([68, 60, 112, 104], fill=(35, 37, 40), outline=(70, 75, 80))
    draw.text((90, 82), 'NXP i.MX', fill=(230, 235, 240), font=font_xs, anchor='mm')
    draw.text((90, 135), 'TEENSY 4.1', fill=(255, 255, 255, 220), font=font_sm, anchor='mm')
    save(im, 'teensy41')

def gen_breadboard():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Solderless breadboard
    draw.rounded_rectangle([15, 25, 165, 155], radius=6, fill=(245, 246, 248), outline=(200, 205, 210), width=2)
    # Power rails (red & blue lines)
    draw.line([25, 35, 155, 35], fill=(220, 40, 40), width=2)
    draw.line([25, 45, 155, 45], fill=(30, 100, 220), width=2)
    draw.line([25, 135, 155, 135], fill=(220, 40, 40), width=2)
    draw.line([25, 145, 155, 145], fill=(30, 100, 220), width=2)
    # Central divider notch
    draw.rectangle([15, 88, 165, 92], fill=(215, 220, 225))
    # Tie point holes (matrix of tiny square contacts)
    for x in range(30, 155, 10):
        for y in [35, 45, 58, 68, 78, 102, 112, 122, 135, 145]:
            draw.rectangle([x-1.5, y-1.5, x+1.5, y+1.5], fill=(60, 65, 75), outline=(180, 185, 190))
    save(im, 'breadboard')
    save(im, 'breadboard_small')

def gen_resistor():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Metal axial leads
    draw.line([15, 90, 165, 90], fill=(185, 190, 195), width=4)
    # Ceramic body
    draw.rounded_rectangle([45, 72, 135, 108], radius=10, fill=(216, 195, 158), outline=(175, 150, 110), width=2)
    # Color bands (Red, Red, Brown, Gold = 220 Ohm)
    bands = [(62, (200, 30, 30)), (78, (200, 30, 30)), (94, (120, 60, 20)), (118, (218, 165, 32))]
    for bx, color in bands:
        draw.rectangle([bx-3, 72, bx+3, 108], fill=color)
    # Gloss highlight
    draw.line([50, 78, 130, 78], fill=(255, 255, 255, 120), width=2)
    save(im, 'resistor')

def gen_leds():
    led_colors = [
        ('led', (235, 35, 35), (255, 100, 100)),
        ('led_green', (35, 200, 60), (100, 255, 120)),
        ('led_blue', (30, 120, 240), (100, 180, 255)),
        ('led_yellow', (240, 210, 30), (255, 240, 100)),
        ('led_orange', (245, 130, 25), (255, 180, 90)),
        ('led_white', (230, 240, 250), (255, 255, 255)),
    ]
    for comp_id, col, glow in led_colors:
        im = create_canvas(); draw = ImageDraw.Draw(im)
        draw_led_bulb(draw, 90, 55, col, glow, size=36)
        save(im, comp_id)

def gen_rgb_led():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # 4 leads
    for i, x in enumerate([72, 84, 96, 108]):
        h = 42 if i == 1 else 36 # Cathode longer
        draw.line([x, 90, x, 90 + h], fill=(190, 195, 200), width=2)
    # Diffused milky dome
    draw_led_bulb(draw, 90, 55, (235, 240, 245), (200, 210, 220), size=36)
    # RGB color reflections
    draw.ellipse([80, 48, 86, 54], fill=(240, 40, 40, 190))
    draw.ellipse([92, 48, 98, 54], fill=(40, 220, 40, 190))
    draw.ellipse([86, 58, 92, 64], fill=(40, 120, 240, 190))
    save(im, 'rgb_led')

def gen_ultrasonic():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Blue PCB
    draw_pcb(draw, [20, 50, 160, 135], color=(0, 95, 170), border=(0, 65, 125), radius=5)
    # Two silver transducer cylinders (Transmitter T & Receiver R)
    for cx in [60, 120]:
        # Outer mesh rim
        draw.ellipse([cx-26, 40, cx+26, 92], fill=(195, 200, 205), outline=(130, 135, 140), width=2)
        # Inner black mesh
        draw.ellipse([cx-20, 46, cx+20, 86], fill=(40, 42, 45), outline=(90, 95, 100))
        # Center piezo disc
        draw.ellipse([cx-8, 58, cx+8, 74], fill=(160, 165, 170))
    # 4 header pins at bottom
    draw_pin_strip(draw, 72, 133, count=4, horizontal=True, pitch=10, pin_color=(220, 180, 50))
    draw.text((90, 115), 'HC-SR04', fill=(255, 255, 255, 230), font=font_sm, anchor='mm')
    save(im, 'hcsr04')

def gen_servo():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Transparent blue plastic body (SG90)
    draw.rounded_rectangle([45, 60, 135, 140], radius=4, fill=(0, 120, 215), outline=(0, 90, 170), width=2)
    # Mounting tabs on sides
    draw.rectangle([30, 80, 45, 95], fill=(0, 120, 215), outline=(0, 90, 170))
    draw.rectangle([135, 80, 150, 95], fill=(0, 120, 215), outline=(0, 90, 170))
    draw.ellipse([34, 84, 40, 90], fill=(255, 255, 255))
    draw.ellipse([140, 84, 146, 90], fill=(255, 255, 255))
    # Top cylindrical gear tower
    draw.ellipse([70, 35, 110, 75], fill=(0, 135, 235), outline=(0, 100, 180), width=2)
    # White splined output horn
    draw.rounded_rectangle([60, 45, 120, 65], radius=8, fill=(245, 245, 248), outline=(190, 195, 200), width=2)
    draw.ellipse([84, 49, 96, 61], fill=(180, 185, 190))
    draw.text((90, 110), 'SG90', fill=(255, 255, 255, 230), font=font_lg, anchor='mm')
    # 3-wire ribbon cable at bottom
    draw.rectangle([80, 140, 86, 165], fill=(130, 70, 20)) # brown
    draw.rectangle([87, 140, 93, 165], fill=(220, 40, 40))  # red
    draw.rectangle([94, 140, 100, 165], fill=(240, 150, 20)) # orange
    save(im, 'servo')
    save(im, 'servo_continuous')

def gen_lcd1602():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Dark green PCB
    draw_pcb(draw, [15, 40, 165, 140], color=(0, 95, 45), border=(0, 70, 30), radius=5)
    # Metal bezel frame
    draw.rounded_rectangle([25, 52, 155, 128], radius=3, fill=(35, 38, 42), outline=(70, 75, 80), width=2)
    # Backlit LCD screen (blue or yellow-green)
    draw.rectangle([35, 62, 145, 118], fill=(0, 100, 220))
    # Characters simulated matrix
    for y in [75, 95]:
        draw.text((45, y), 'Hello, ArduSim!', fill=(255, 255, 255, 240), font=font_sm)
    # 16-pin header at top left
    draw_pin_strip(draw, 25, 44, count=16, horizontal=True, pitch=7, pin_color=(220, 180, 50))
    save(im, 'lcd1602')
    save(im, 'lcd1602_i2c')
    save(im, 'lcd2004_i2c')

def gen_oled():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Blue PCB
    draw_pcb(draw, [25, 35, 155, 145], color=(0, 80, 160), border=(0, 60, 120), radius=4)
    # Glass OLED panel
    draw.rounded_rectangle([32, 55, 148, 135], radius=2, fill=(15, 18, 22), outline=(50, 55, 65), width=2)
    # Yellow top header area (SSD1306 dual color)
    draw.text((45, 65), '128x64 OLED', fill=(255, 220, 40), font=font_sm)
    # Blue main graphic area
    draw.rectangle([45, 85, 85, 115], outline=(0, 229, 255), width=2)
    draw.ellipse([100, 85, 130, 115], fill=(0, 229, 255))
    # 4-pin header top
    draw_pin_strip(draw, 65, 38, count=4, horizontal=True, pitch=12, pin_color=(220, 180, 50))
    save(im, 'oled_ssd1306')
    save(im, 'u8g2_oled')
    save(im, 'tft_display')

def gen_potentiometer():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Metal casing
    draw.ellipse([35, 30, 145, 140], fill=(195, 200, 205), outline=(130, 135, 140), width=2)
    # Blue/black rotary knob
    draw.ellipse([50, 45, 130, 125], fill=(0, 105, 190), outline=(0, 75, 140), width=2)
    # Pointer notch
    draw.line([90, 50, 90, 70], fill=(255, 255, 255), width=3)
    # 3 solder lug terminals at bottom
    for x in [60, 90, 120]:
        draw.rectangle([x-5, 138, x+5, 168], fill=(190, 195, 200), outline=(130, 135, 140))
        draw.ellipse([x-2.5, 155, x+2.5, 161], fill=(40, 45, 50))
    save(im, 'potentiometer')
    save(im, 'rotary_encoder')

def gen_push_button():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Metal gull-wing leads
    for y in [65, 115]:
        draw.rectangle([15, y-3, 35, y+3], fill=(190, 195, 200), outline=(130, 135, 140))
        draw.rectangle([145, y-3, 165, y+3], fill=(190, 195, 200), outline=(130, 135, 140))
    # Square tactile switch base
    draw.rounded_rectangle([35, 45, 145, 135], radius=8, fill=(35, 37, 40), outline=(60, 65, 70), width=2)
    # Metal top plate
    draw.rounded_rectangle([45, 55, 135, 125], radius=6, fill=(185, 190, 195), outline=(130, 135, 140))
    # Round button plunger (black or red)
    draw.ellipse([65, 65, 115, 115], fill=(215, 35, 35), outline=(160, 20, 20), width=2)
    draw.ellipse([75, 75, 95, 95], fill=(240, 70, 70))
    save(im, 'push_button')

def gen_dht11():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Cyan-blue slotted sensor housing
    draw.rounded_rectangle([45, 30, 135, 125], radius=6, fill=(0, 140, 215), outline=(0, 100, 160), width=2)
    # Vent slots
    for y in range(45, 115, 14):
        draw.rounded_rectangle([58, y, 122, y+6], radius=3, fill=(0, 95, 150))
    draw.text((90, 110), 'DHT11', fill=(255, 255, 255, 230), font=font_sm, anchor='mm')
    # 3/4 metal pins
    for x in [65, 82, 98, 115]:
        draw.rectangle([x-2, 125, x+2, 165], fill=(190, 195, 200), outline=(130, 135, 140))
    save(im, 'dht11')

def gen_pir():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Green PCB
    draw_pcb(draw, [25, 35, 155, 145], color=(0, 115, 50), border=(0, 80, 35), radius=5)
    # White Fresnel hemispherical lens dome
    draw.ellipse([45, 45, 135, 135], fill=(248, 250, 252), outline=(200, 205, 210), width=2)
    # Polyhedral faceted lines
    draw.ellipse([60, 60, 120, 120], outline=(210, 215, 220), width=2)
    draw.ellipse([75, 75, 105, 105], outline=(210, 215, 220), width=2)
    draw.line([45, 90, 135, 90], fill=(210, 215, 220), width=2)
    draw.line([90, 45, 90, 135], fill=(210, 215, 220), width=2)
    # Trim pots on PCB corners
    draw.rectangle([30, 125, 44, 139], fill=(240, 140, 20))
    draw.rectangle([136, 125, 150, 139], fill=(240, 140, 20))
    save(im, 'pir')

def gen_ldr():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Leads
    draw.line([75, 105, 75, 165], fill=(190, 195, 200), width=3)
    draw.line([105, 105, 105, 165], fill=(190, 195, 200), width=3)
    # Circular ceramic disc
    draw.ellipse([45, 25, 135, 115], fill=(245, 225, 175), outline=(200, 165, 100), width=2)
    # Serpentine red Cadmium Sulfide track
    points = [
        (60, 45), (120, 45), (120, 58), (60, 58),
        (60, 71), (120, 71), (120, 84), (60, 84),
        (60, 97), (120, 97)
    ]
    draw.line(points, fill=(195, 45, 30), width=4, joint='curve')
    save(im, 'ldr')

def gen_relay():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Blue PCB
    draw_pcb(draw, [20, 25, 160, 155], color=(0, 90, 160), border=(0, 60, 120), radius=5)
    # Songle 5V blue cube relay
    draw.rounded_rectangle([45, 45, 125, 135], radius=4, fill=(0, 115, 205), outline=(0, 80, 155), width=2)
    draw.text((85, 70), 'SONGLE', fill=(255, 255, 255, 230), font=font_sm, anchor='mm')
    draw.text((85, 90), 'SRD-05VDC', fill=(255, 255, 255, 200), font=font_xs, anchor='mm')
    draw.text((85, 110), '10A 250VAC', fill=(255, 255, 255, 180), font=font_xs, anchor='mm')
    # Green screw terminal block on right
    draw.rectangle([130, 50, 155, 130], fill=(0, 140, 65), outline=(0, 95, 45), width=2)
    for y in [65, 90, 115]:
        draw.ellipse([136, y-5, 148, y+7], fill=(200, 165, 40))
        draw.line([138, y+1, 146, y+1], fill=(50, 40, 10), width=2)
    save(im, 'relay')
    save(im, 'ssr_8ch')

def gen_dc_motor():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Silver metal cylindrical can
    draw.rounded_rectangle([40, 50, 140, 145], radius=15, fill=(205, 210, 215), outline=(145, 150, 155), width=2)
    # Curved cylindrical shading
    draw.rectangle([55, 52, 75, 143], fill=(235, 240, 245, 120))
    # Brass axle shaft extending from top
    draw.rectangle([84, 15, 96, 50], fill=(218, 165, 32), outline=(170, 125, 20), width=2)
    # Rear plastic cap and solder lugs at bottom
    draw.rectangle([55, 145, 125, 155], fill=(35, 37, 40))
    draw.rectangle([60, 155, 72, 170], fill=(190, 195, 200))
    draw.rectangle([108, 155, 120, 170], fill=(190, 195, 200))
    save(im, 'dc_motor')
    save(im, 'stepper_28byj')
    save(im, 'nema17')

def gen_ics():
    ic_list = [
        ('ic_555', 'NE555', 8),
        ('ic_74hc595', '74HC595', 16),
        ('ic_74hc00', '74HC00', 14),
        ('ic_74hc04', '74HC04', 14),
        ('ic_74hc08', '74HC08', 14),
        ('ic_74hc32', '74HC32', 14),
        ('ic_74hc86', '74HC86', 14),
        ('ic_74hc4017', '74HC4017', 16),
        ('lm358', 'LM358', 8),
        ('lm741', 'LM741', 8),
        ('lm324', 'LM324', 14),
        ('lm393', 'LM393', 8),
        ('ic_8255', '8255 PPI', 40),
        ('intel_8085', 'i8085 CPU', 40),
        ('intel_8051', '8051 MCU', 40),
    ]
    for comp_id, label, pins in ic_list:
        im = create_canvas(); draw = ImageDraw.Draw(im)
        w = 90 if pins > 20 else 70
        h = 135 if pins > 20 else (100 if pins > 8 else 80)
        draw_dip_ic(draw, [90 - w//2, 90 - h//2, 90 + w//2, 90 + h//2], label=label, pin_count=pins)
        save(im, comp_id)

def gen_battery():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # 9V Battery
    draw.rounded_rectangle([45, 45, 135, 155], radius=6, fill=(28, 30, 34), outline=(50, 52, 56), width=2)
    # Top copper/gold band
    draw.rectangle([45, 45, 135, 75], fill=(195, 135, 30))
    # Terminals at top (+ and -)
    draw.rounded_rectangle([60, 25, 78, 45], radius=4, fill=(190, 195, 200), outline=(130, 135, 140))
    draw.ellipse([102, 25, 120, 45], fill=(190, 195, 200), outline=(130, 135, 140))
    draw.text((90, 110), '9V', fill=(255, 255, 255, 240), font=font_xl, anchor='mm')
    draw.text((90, 135), 'POWER', fill=(195, 135, 30), font=font_sm, anchor='mm')
    save(im, 'battery')

def gen_buzzer():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Black cylinder
    draw.ellipse([40, 40, 140, 140], fill=(25, 27, 30), outline=(50, 55, 60), width=2)
    # Inner sound hole
    draw.ellipse([75, 75, 105, 105], fill=(12, 13, 15), outline=(40, 42, 45))
    draw.text((120, 50), '+', fill=(255, 255, 255, 230), font=font_lg, anchor='mm')
    # Pins
    draw.line([70, 135, 70, 165], fill=(190, 195, 200), width=3)
    draw.line([110, 135, 110, 165], fill=(190, 195, 200), width=3)
    save(im, 'buzzer')

def gen_joystick():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Blue PCB
    draw_pcb(draw, [25, 25, 155, 155], color=(0, 90, 160), border=(0, 60, 120), radius=5)
    # Metal gimbal bracket
    draw.rounded_rectangle([45, 45, 135, 135], radius=6, fill=(185, 190, 195), outline=(130, 135, 140), width=2)
    # Rubberized thumbstick cap
    draw.ellipse([55, 55, 125, 125], fill=(30, 32, 35), outline=(55, 60, 65), width=2)
    draw.ellipse([70, 70, 110, 110], fill=(45, 48, 52))
    # 5-pin header
    draw_pin_strip(draw, 35, 152, count=5, horizontal=True, pitch=8, pin_color=(220, 180, 50))
    save(im, 'joystick')

def gen_keypad():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Membrane matrix keypad 4x4
    draw.rounded_rectangle([30, 20, 150, 160], radius=8, fill=(35, 38, 42), outline=(60, 65, 70), width=2)
    keys = [
        ['1', '2', '3', 'A'],
        ['4', '5', '6', 'B'],
        ['7', '8', '9', 'C'],
        ['*', '0', '#', 'D']
    ]
    for r in range(4):
        for c in range(4):
            kx = 45 + c * 25
            ky = 35 + r * 28
            is_col_d = c == 3
            fill_col = (195, 45, 45) if is_col_d else (50, 55, 60)
            draw.rounded_rectangle([kx-10, ky-10, kx+10, ky+10], radius=3, fill=fill_col)
            draw.text((kx, ky), keys[r][c], fill=(255, 255, 255), font=font_sm, anchor='mm')
    save(im, 'keypad_4x4')

def gen_multimeter():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # Yellow rubber holster
    draw.rounded_rectangle([35, 15, 145, 165], radius=16, fill=(245, 180, 20), outline=(195, 135, 10), width=2)
    # Black body inset
    draw.rounded_rectangle([45, 25, 135, 155], radius=10, fill=(30, 32, 35))
    # LCD Display
    draw.rounded_rectangle([52, 35, 128, 70], radius=3, fill=(185, 200, 185), outline=(100, 115, 100))
    draw.text((90, 52), '12.45 V', fill=(25, 35, 25), font=font_lg, anchor='mm')
    # Rotary selection dial
    draw.ellipse([65, 82, 115, 132], fill=(45, 48, 52), outline=(75, 80, 85), width=2)
    draw.line([90, 85, 90, 107], fill=(245, 180, 20), width=3)
    # Banana probe jacks
    for jx, jcol in [(62, (200, 30, 30)), (90, (30, 30, 30)), (118, (200, 180, 30))]:
        draw.ellipse([jx-5, 138, jx+5, 148], fill=jcol)
        draw.ellipse([jx-2, 141, jx+2, 145], fill=(15, 15, 15))
    save(im, 'multimeter')

def gen_wifi_module():
    im = create_canvas(); draw = ImageDraw.Draw(im)
    # ESP-01 Blue PCB
    draw_pcb(draw, [35, 30, 145, 150], color=(0, 75, 145), border=(0, 50, 105), radius=4)
    # Meandering PCB gold antenna
    draw.line([45, 42, 135, 42], fill=(218, 165, 32), width=2)
    draw.line([45, 50, 135, 50], fill=(218, 165, 32), width=2)
    # 2x4 header
    for r in range(2):
        for c in range(4):
            px = 60 + c * 15
            py = 120 + r * 15
            draw.ellipse([px-3, py-3, px+3, py+3], fill=(218, 165, 32))
    draw.text((90, 85), 'ESP8266', fill=(255, 255, 255, 230), font=font_md, anchor='mm')
    save(im, 'wifi_module')

def gen_generic_sensor(comp_id, label, pcb_color=(0, 95, 160)):
    im = create_canvas(); draw = ImageDraw.Draw(im)
    draw_pcb(draw, [30, 30, 150, 150], color=pcb_color, border=(pcb_color[0]//2, pcb_color[1]//2, pcb_color[2]//2), radius=5)
    # Chip in middle
    draw.rounded_rectangle([60, 60, 120, 110], radius=3, fill=(30, 32, 35), outline=(65, 70, 75), width=2)
    draw.text((90, 85), label, fill=(240, 245, 250), font=font_sm, anchor='mm')
    # Header pins bottom
    draw_pin_strip(draw, 50, 145, count=4, horizontal=True, pitch=12, pin_color=(220, 180, 50))
    save(im, comp_id)

def main():
    print('Generating real electronic component PNG images...')
    # Boards
    gen_arduino_uno()
    gen_arduino_nano()
    gen_esp32()
    gen_pico()
    gen_teensy()
    gen_generic_sensor('stm32f746_disco', 'STM32', (0, 115, 60))
    gen_generic_sensor('lpc2148', 'LPC2148', (0, 70, 140))
    gen_generic_sensor('industrial_plc', 'ARDU-PLC', (60, 65, 70))
    # Passives
    gen_breadboard()
    gen_resistor()
    gen_generic_sensor('capacitor', '100uF', (20, 70, 150))
    gen_generic_sensor('diode_1n4007', '1N4007', (35, 37, 40))
    gen_generic_sensor('bridge_rectifier', 'BRIDGE', (35, 37, 40))
    gen_generic_sensor('npn_transistor', '2N2222', (35, 37, 40))
    gen_generic_sensor('pnp_transistor', '2N3906', (35, 37, 40))
    gen_generic_sensor('n_mosfet', 'IRF540N', (35, 37, 40))
    gen_generic_sensor('p_mosfet', 'IRF9540', (35, 37, 40))
    gen_generic_sensor('n_jfet', '2N5457', (35, 37, 40))
    gen_generic_sensor('p_jfet', 'J175', (35, 37, 40))
    # Output & Displays
    gen_leds()
    gen_rgb_led()
    gen_buzzer()
    gen_lcd1602()
    gen_oled()
    gen_generic_sensor('seg7', '7-SEG', (30, 32, 35))
    gen_generic_sensor('tm1637', 'TM1637', (0, 70, 140))
    gen_generic_sensor('neopixel', 'WS2812B', (20, 20, 22))
    gen_generic_sensor('neopixel_strip', 'STRIP', (20, 20, 22))
    gen_generic_sensor('neopixel_ring', 'RING', (20, 20, 22))
    gen_generic_sensor('neopixel_8x8_matrix', '8x8 RGB', (20, 20, 22))
    gen_generic_sensor('max7219', 'MAX7219', (0, 95, 45))
    gen_generic_sensor('bulb_12v', '12V BULB', (210, 180, 30))
    gen_generic_sensor('ili9341', 'ILI9341', (150, 30, 30))
    gen_generic_sensor('ir_led', 'IR LED', (30, 35, 60))
    gen_generic_sensor('multi_led_array', 'LED BAR', (35, 38, 42))
    # Input
    gen_potentiometer()
    gen_push_button()
    gen_joystick()
    gen_keypad()
    gen_generic_sensor('dip_switch', 'DIP-SW', (0, 90, 170))
    gen_generic_sensor('slide_switch', 'SWITCH', (180, 185, 190))
    gen_generic_sensor('ir_remote', 'REMOTE', (30, 32, 35))
    gen_generic_sensor('ir_receiver', 'VS1838B', (40, 42, 45))
    # Actuators
    gen_servo()
    gen_dc_motor()
    gen_relay()
    gen_generic_sensor('l298n', 'L298N', (140, 30, 30))
    gen_generic_sensor('tb6600', 'TB6600', (30, 32, 35))
    # Sensors
    gen_ultrasonic()
    gen_dht11()
    gen_pir()
    gen_ldr()
    gen_generic_sensor('mpu6050', 'MPU-6050', (0, 80, 160))
    gen_generic_sensor('ds3231', 'DS3231', (0, 70, 150))
    gen_generic_sensor('ds18b20', 'DS18B20', (35, 38, 40))
    gen_generic_sensor('ir_obstacle', 'OBSTACLE', (0, 100, 50))
    gen_generic_sensor('flex_sensor', 'FLEX', (50, 120, 60))
    gen_generic_sensor('thermistor', 'NTC', (35, 38, 40))
    gen_generic_sensor('lm35_sensor', 'LM35', (35, 38, 40))
    gen_generic_sensor('bme280', 'BME280', (110, 35, 140))
    gen_generic_sensor('vl53l0x', 'VL53L0X', (110, 35, 140))
    gen_generic_sensor('hx711', 'HX711', (0, 90, 60))
    gen_generic_sensor('water_flow_sensor', 'YF-S201', (30, 32, 35))
    gen_generic_sensor('load_cell', 'LOADCELL', (180, 185, 190))
    gen_generic_sensor('bh1750', 'BH1750', (0, 80, 160))
    gen_generic_sensor('ina219', 'INA219', (110, 35, 140))
    gen_generic_sensor('max6675', 'MAX6675', (0, 80, 160))
    gen_generic_sensor('v_to_i_420ma', 'V->4-20mA', (0, 90, 50))
    gen_generic_sensor('i_to_v_420ma', '4-20mA->V', (0, 90, 50))
    # Power
    gen_battery()
    gen_generic_sensor('power_5v', '5V VCC', (210, 40, 40))
    gen_generic_sensor('power_gnd', 'GND', (30, 32, 35))
    gen_generic_sensor('mb102_power', 'MB102', (0, 90, 50))
    gen_generic_sensor('bench_power_supply', 'BENCH PSU', (215, 45, 45))
    # ICs
    gen_ics()
    # Audio & Communication
    gen_wifi_module()
    gen_generic_sensor('max98357a', 'MAX98357', (110, 35, 140))
    gen_generic_sensor('speaker_4ohm', 'SPEAKER', (170, 175, 180))
    gen_generic_sensor('dfplayer_mini', 'DFPlayer', (0, 80, 160))
    gen_generic_sensor('mcp2515_can', 'CAN BUS', (0, 90, 160))
    gen_generic_sensor('w5500_module', 'W5500', (0, 80, 160))
    gen_generic_sensor('lora_module', 'SX1278', (0, 70, 150))
    gen_generic_sensor('sd_card', 'SD CARD', (0, 85, 160))
    gen_generic_sensor('hc05', 'HC-05 BT', (0, 80, 160))
    gen_generic_sensor('gps_neo6m', 'GPS NEO6', (0, 75, 150))
    gen_generic_sensor('rc522', 'RFID-RC522', (0, 80, 160))
    gen_generic_sensor('rfid_card', 'MIFARE', (240, 245, 250))
    gen_generic_sensor('gsm_module_2g', 'GSM 2G', (0, 85, 160))
    gen_generic_sensor('gsm_module_4g', 'GSM 4G', (0, 85, 160))
    gen_generic_sensor('gsm_module_5g', 'GSM 5G', (0, 85, 160))
    # Instruments
    gen_multimeter()
    gen_generic_sensor('func_gen', 'FUNC GEN', (50, 55, 60))
    gen_generic_sensor('dso_4ch', '4CH DSO', (40, 45, 50))
    gen_generic_sensor('probe', 'PROBE', (0, 180, 220))
    gen_generic_sensor('logic_level_in', 'LOGIC IN', (0, 140, 220))
    gen_generic_sensor('logic_level_out', 'LOGIC OUT', (220, 100, 20))

    files = [f for f in os.listdir(OUT_DIR) if f.endswith('.png')]
    print(f'Done! Successfully generated {len(files)} component PNG images in {OUT_DIR}')

if __name__ == '__main__':
    main()
