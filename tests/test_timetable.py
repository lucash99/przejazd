import io
import unittest
from zipfile import ZipFile

from scripts.timetable import map_tracks, route_positions, seconds, track_offsets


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

    def test_lipowskiego_both_directions(self):
        with ZipFile(io.BytesIO(), "w") as feed:
            feed.writestr("shapes.txt",
                "shape_id,shape_pt_lat,shape_pt_lon,shape_dist_traveled\n"
                "south,50.011372,20.035189,21.399\n"
                "south,50.010883,20.035313,21.454\n"
                "north,50.010883,20.035313,3.876\n"
                "north,50.011372,20.035189,3.931\n")
            positions = route_positions(feed)
            self.assertEqual([positions[s][1] for s in ("north", "south")], ["109", "109"])
            tracks = track_offsets(feed, positions, set(positions))
            self.assertEqual([p[2] for p in tracks["north"]], [-22, 33])
            self.assertEqual([p[2] for p in tracks["south"]], [-33, 22])

    def test_pollanki_local_sections_share_only_identical_tracks(self):
        with ZipFile(io.BytesIO(), "w") as feed:
            feed.writestr("shapes.txt",
                "shape_id,shape_pt_lat,shape_pt_lon,shape_dist_traveled\n"
                "east,50.02,18,0\n"
                "east,50.020458,20.036182,100\n"
                "east,50.01997,20.039583,100.249\n"
                "east,50.02,22,201\n"
                "same,50.020458,20.036182,0\n"
                "same,50.01997,20.039583,0.249\n"
                "west,50.01997,20.039583,0\n"
                "west,50.020458,20.036182,0.249\n")
            entries = [[None]*9+[s] for s in ("east", "same", "west")]
            tracks = map_tracks(feed, route_positions(feed), entries)
            east, same, west = [e[9] for e in entries]
            self.assertEqual(east, same)
            self.assertNotEqual(east, west)
            self.assertEqual(len(tracks), 2)
            self.assertEqual(len(tracks[east]), 2)
            self.assertEqual(tracks[east][0][2], -tracks[west][-1][2])
