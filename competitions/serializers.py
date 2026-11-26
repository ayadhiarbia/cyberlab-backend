from rest_framework import serializers

from accounts.models import User
from .models import CompetitionSession, TeamAssignment


class CompetitionSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = CompetitionSession
        fields = ['id', 'title', 'start_time', 'end_time', 'is_active']
        read_only_fields = ['id']

    def validate(self, attrs):
        start_time = attrs.get('start_time', getattr(self.instance, 'start_time', None))
        end_time = attrs.get('end_time', getattr(self.instance, 'end_time', None))
        if start_time and end_time and end_time <= start_time:
            raise serializers.ValidationError({
                'end_time': 'La date de fin doit être postérieure à la date de début.'
            })
        return attrs


class TeamAssignmentWriteSerializer(serializers.Serializer):
    user_id = serializers.PrimaryKeyRelatedField(
        source='user',
        queryset=User.objects.filter(role=User.Role.STUDENT),
    )
    team = serializers.ChoiceField(choices=TeamAssignment.Team.choices)
