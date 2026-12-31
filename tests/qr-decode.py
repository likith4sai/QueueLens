import json,sys
import cv2
import numpy as np
v=json.load(sys.stdin)
m=np.array(v["matrix"],dtype=np.uint8)
image=np.pad((1-m)*255,4,constant_values=255)
image=cv2.resize(image,None,fx=12,fy=12,interpolation=cv2.INTER_NEAREST)
decoded,_,_=cv2.QRCodeDetector().detectAndDecode(image)
assert decoded==v["value"],"QR failed exact decode"
print("PASS actual public QR URL decoded with OpenCV.")
