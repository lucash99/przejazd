import io
import unittest
from zipfile import ZipFile

from scripts.timetable import route_positions, seconds


class TimetableTest(unittest.TestCase):
    def test_overnight(self):
        self.assertEqual(seconds("25:10:30"), 86400+4230)

    def test_track_projection(self):
        with ZipFile(io.BytesIO(), "w") as feed:
            feed.writestr("shapes.txt",
                "shape_id,shape_pt_lat,shape_pt_lon,shape_dist_traveled\n"
                "express,50.01997,20.039583,147.798\n"
                "express,50.020458,20.036182,148.047\n"
                "elsewhere,50.0171,20.038,1\n"
                "elsewhere,50.0170,20.035,2\n"
                "freight,50.020511,20.038,0\n"
                "freight,50.020511,20.0391,0.1\n")
            positions = route_positions(feed)
            self.assertNotIn("elsewhere", positions)
            self.assertEqual(positions["express"][1], "91")
            self.assertAlmostEqual(positions["express"][2], 147.963, places=2)
            self.assertEqual(positions["freight"][1], "100")
