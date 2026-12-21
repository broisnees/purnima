package app.purnima.calendar

import org.junit.Assert.*
import org.junit.Test

class MoonSkyTest {
    @Test fun fullMoonStartsWaningHalf() {
        val before = MoonSky.Phase(179.99, 179.99, 1.0)
        val full = MoonSky.Phase(180.0, 180.0, 1.0)
        assertTrue(before.waxing)
        assertEquals(14, before.tithi)
        assertFalse(full.waxing)
        assertEquals(15, full.tithi)
    }
}
