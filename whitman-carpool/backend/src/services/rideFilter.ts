import { PrismaClient, Ride, RideRequest, RideStatus, RequestStatus } from '@prisma/client';
export interface ParsedQuery {
    destination?: string;
    origin?: string;
    dateFrom?: Date;
    dateTo?: Date;
}

export type RideWithDriver = Ride & {
    driver: {
        id: string;
        name: string;
        classYear: number | null;
        isVerified: boolean;
    };
};

export interface FilterOptions {
    destination?: string;
    origin?: string;
    dateFrom?: Date;
    dateTo?: Date;
    status?: RideStatus;
    limit?: number;
}

/**
 * Service for filtering rides and ride requests based on query parameters
 */
export class RideFilterService {
    private prisma: PrismaClient;

    constructor(prisma: PrismaClient) {
        this.prisma = prisma;
    }

    /**
     * Filter rides based on parsed query or explicit options
     */
    async filterRides(options: FilterOptions): Promise<RideWithDriver[]> {
        const where: any = {
            status: options.status || RideStatus.ACTIVE,
            availableSeats: { gt: 0 },
        };

        // Destination filter (case-insensitive contains)
        if (options.destination) {
            where.destination = {
                contains: options.destination,
                mode: 'insensitive',
            };
        }

        // Origin filter (case-insensitive contains)
        if (options.origin) {
            where.origin = {
                contains: options.origin,
                mode: 'insensitive',
            };
        }

        // Date range filter
        if (options.dateFrom || options.dateTo) {
            where.departureDate = {};
            if (options.dateFrom) {
                where.departureDate.gte = options.dateFrom;
            }
            if (options.dateTo) {
                where.departureDate.lte = options.dateTo;
            }
        }

        const rides = await this.prisma.ride.findMany({
            where,
            include: {
                driver: {
                    select: {
                        id: true,
                        name: true,
                        classYear: true,
                        isVerified: true,
                        avatarUrl: true,
                    },
                },
            },
            orderBy: {
                departureDate: 'asc',
            },
            take: options.limit || 20,
        });

        return rides as RideWithDriver[];
    }

    /**
     * Filter rides using a parsed natural language query
     */
    async filterRidesFromQuery(query: ParsedQuery): Promise<RideWithDriver[]> {
        return this.filterRides({
            destination: query.destination,
            origin: query.origin,
            dateFrom: query.dateFrom,
            dateTo: query.dateTo,
        });
    }

    /**
     * Filter ride requests based on options
     */
    async filterRideRequests(options: FilterOptions): Promise<RideRequest[]> {
        const where: any = {
            status: RequestStatus.OPEN,
        };

        if (options.destination) {
            where.destination = {
                contains: options.destination,
                mode: 'insensitive',
            };
        }

        if (options.origin) {
            where.origin = {
                contains: options.origin,
                mode: 'insensitive',
            };
        }

        if (options.dateFrom || options.dateTo) {
            where.preferredDate = {};
            if (options.dateFrom) {
                where.preferredDate.gte = options.dateFrom;
            }
            if (options.dateTo) {
                where.preferredDate.lte = options.dateTo;
            }
        }

        return this.prisma.rideRequest.findMany({
            where,
            include: {
                requester: {
                    select: {
                        id: true,
                        name: true,
                        classYear: true,
                        isVerified: true,
                        avatarUrl: true,
                    },
                },
            },
            orderBy: {
                preferredDate: 'asc',
            },
            take: options.limit || 20,
        });
    }

    /**
     * Get rides for today
     */
    async getTodaysRides(): Promise<RideWithDriver[]> {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const endOfDay = new Date(today);
        endOfDay.setHours(23, 59, 59, 999);

        return this.filterRides({
            dateFrom: today,
            dateTo: endOfDay,
        });
    }

    /**
     * Get upcoming rides (next 7 days)
     */
    async getUpcomingRides(limit: number = 10): Promise<RideWithDriver[]> {
        const now = new Date();
        const nextWeek = new Date(now);
        nextWeek.setDate(nextWeek.getDate() + 7);

        return this.filterRides({
            dateFrom: now,
            dateTo: nextWeek,
            limit,
        });
    }
}

// Factory function to create service instance
export function createRideFilterService(prisma: PrismaClient): RideFilterService {
    return new RideFilterService(prisma);
}
