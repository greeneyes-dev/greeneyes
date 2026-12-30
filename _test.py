import os
import time
from datetime import datetime
from _telemetry import telemetry as instrumentation
from _logger import set_log_level
from _server_utils import TelemetryConnectionManager, start_server
set_log_level(1)
import random
import numpy as np
from PIL import Image

denoise_flag = False
denoise_ctr = 0

def fn(x):
    global denoise_flag
    denoise_flag = True
    return f"stabilizing liveRandNumChan at 1000 for {5 - denoise_ctr} ticks"


if __name__ == "__main__":
    # Boilerplate below (creds/auth optional)
    # DEMO - root 4NU5t800UNEgdbTmDT4gUXiQANJotkUa
    creds = ""#"root aUJKfPUh5xNDKjwor85BXoQEdouDSFxH"
    use_tls, access_token, refresh_token = start_server(host='0.0.0.0', workers=1, credentials=creds, secret="hi")
    instrumentation.set_target(proj="demo", inst="inst1", iteration=0, use_subproc=True, auth=access_token)
    instrumentation.hook(lambda x: fn(x), code="denoiseDemo")

    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
    IMG_DIR = os.path.join(BASE_DIR, "demo-images")

    img_files = [
        "bison.jpg",
        "clownfish.jpg",
        "elephant.jpg",
        "fox.jpg",
        "jellyfish.jpg",
        "panda.jpg",
        "snail.jpg",
        "tiger.jpg",
        "tucan.jpg",
        "turtle.jpg",
        "whale.jpg",
    ]

    img_data = []
    for filename in img_files:
        fp = os.path.join(IMG_DIR, filename)

        # Load + shrink before converting to array
        img = Image.open(fp).convert("RGB")
        img.thumbnail((256, 256))  # <-- SHRINK HERE

        arr = np.array(img)
        img_data.append(arr)

    i = 0
    while True:
        t1 = time.perf_counter()
        noise = random.random()
        noise2 = random.random()

        if denoise_flag:
            instrumentation.send("liveRandNumChan", value=1000, passthrough=True)
            denoise_ctr += 1
            if denoise_ctr == 5:
                denoise_ctr = 0
                denoise_flag = False
        else:
            instrumentation.send("liveRandNumChan", value=1000 * noise, passthrough=True)

        # if i < 128:
        #     instrumentation.send("staticLinearAscChan", value=100 * i, passthrough=False)
        #
        # if i == 0:
        #     instrumentation.send('publisherStartTime', value=datetime.now(), passthrough=False)

        instrumentation.send("electricalMachine", tag="voltage", value=(noise * 100), passthrough=True)
        instrumentation.send("electricalMachine", tag="watts", value=(noise2 * 64), passthrough=True)
        instrumentation.send("electricalMachine", tag="ohms", value=100 - (noise2 * 100), passthrough=True)
        instrumentation.send("electricalMachine", tag="hertz", value=100 + (noise * 10), passthrough=True)

        instrumentation.send('animalDescChan', value=img_files[i % 10], passthrough=True)
        instrumentation.send('animalImgChan', value=img_data[i % 10], passthrough=True)

        instrumentation.send('globalPushCount', value=i, passthrough=True)
        instrumentation.send('noise1', value=noise, passthrough=True)
        instrumentation.send('noise2', value=noise2, passthrough=True)

        t2 = time.perf_counter()
        elapsed_ms = (t2 - t1) * 1000
        instrumentation.send('publisherLoopMs', value=elapsed_ms, passthrough=True)

        i += 1
        time.sleep(2)
