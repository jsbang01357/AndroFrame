import numpy as np
from analysis import HormoneAnalyzer

ha = HormoneAnalyzer()
t = np.linspace(0, 24*30, 24*30+1)  # 30일, 1시간 간격
c = ha.nebido_two_compartment(
    t_hours=t,
    dose_times_hours=[0],      # day0에 1회
    dose_mg=1000,              # 1000mg
    f=1.0,
    ester_factor=0.63,
    route_type="Injection"
)
print(c.max(), c[:5])
